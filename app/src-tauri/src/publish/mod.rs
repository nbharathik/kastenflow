//! Putting pages on the web: the window renders them and shows them, and
//! what the person agreed to comes here. It is checked once more (`check.rs`,
//! `html.rs`, `slides_core::photo`), sent to a repository that holds nothing but
//! published pages (`site.rs`, `send.rs`), and remembered in the vault in one
//! change. The repository of a backup is never touched, no name or date of
//! anything else in the vault goes along, and the token is in no message.

mod address;
mod blob;
mod check;
pub mod contract;
mod html;
mod hub;
mod send;
mod site;
#[cfg(test)]
mod tests;
mod tree;

use std::sync::Arc;

use kasten_core::publish::{Item, PublishAsk, PublishSource, Published, Site};
use kasten_core::{Instant, Kasten};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager, State};

use self::check::Checked;
use self::contract::{PublishAccount, PublishSend, SiteLive, SiteSetup};
use self::hub::Hub;
use self::send::Change;
use self::site::Known;
use crate::app_settings::AppSettings;
use crate::backup::blocking;
use crate::backup::contract::BackupError;
use crate::chat::commands::ChatState;
use crate::commands::notes::{HUMAN, OpenVault};
use crate::git_host::endpoints::Endpoints;
use crate::git_host::{self, visibility};

/// One change of the site at a time.
static ONE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

fn vault(state: &OpenVault) -> Result<Arc<Kasten>, BackupError> {
    state.require().map_err(BackupError::other)
}

/// The sign-in, and the repositories to stay out of: every backup confirmed
/// on this computer, and the one this vault names.
async fn hub(app: &AppHandle, chat: &ChatState, kasten: &Kasten) -> Result<Hub, BackupError> {
    let token = git_host::github_token(chat)?.secret;
    let http = chat.http().map_err(BackupError::other)?;
    let ep = Endpoints::github();
    let login = git_host::login_of(app, &http, &ep, &token).await?;
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| BackupError::other(e.to_string()))?;
    let settings = AppSettings::load(&dir);
    let remotes = settings.remotes.values().cloned();
    let backups = remotes
        .chain(kasten.config().git.remote)
        .filter_map(|remote| visibility::repo_of(&remote))
        .collect();
    Ok(Hub {
        http,
        ep,
        token,
        login,
        backups,
        shown_at: None,
    })
}

/// What the vault knows of its site. Before there is one, its mark comes
/// from this vault's own name, so that a set-up left half-way goes on.
async fn known(kasten: &Arc<Kasten>) -> Result<Known, BackupError> {
    let kasten = Arc::clone(kasten);
    blocking(move || {
        let published = kasten.published()?;
        let mark = match &published.site {
            Some(site) => site.mark.clone(),
            None => {
                let id = kasten.vault_id()?;
                let hash = Sha256::digest(format!("published pages of {id}"));
                hash.iter().take(16).map(|b| format!("{b:02x}")).collect()
            }
        };
        Ok(Known {
            mark,
            site: published.site,
            slugs: published.items.into_iter().map(|i| i.item.slug).collect(),
        })
    })
    .await
}

/// Remembers a site that is ready.
async fn settle(kasten: Arc<Kasten>, setup: SiteSetup) -> Result<SiteSetup, BackupError> {
    if let SiteSetup::Ready { site } = &setup {
        let site = site.clone();
        blocking(move || {
            kasten.set_publish_site(&HUMAN, &site, Instant::now())?;
            Ok::<_, BackupError>(())
        })
        .await?;
    }
    Ok(setup)
}

/// What would go out for `ask`, and what stays here. Changes nothing.
#[tauri::command]
pub async fn publish_source(
    state: State<'_, OpenVault>,
    ask: PublishAsk,
) -> Result<PublishSource, BackupError> {
    let kasten = vault(&state)?;
    blocking(move || Ok(kasten.publish_source(&ask)?)).await
}

/// The site and all that is on it, next to the vault as it is now.
#[tauri::command]
pub async fn published(state: State<'_, OpenVault>) -> Result<Published, BackupError> {
    let kasten = vault(&state)?;
    blocking(move || Ok(kasten.published()?)).await
}

/// Whether there is a sign-in and a site, and a free name for a repository.
#[tauri::command]
pub async fn publish_account(
    app: AppHandle,
    state: State<'_, OpenVault>,
    chat: State<'_, ChatState>,
) -> Result<PublishAccount, BackupError> {
    let kasten = vault(&state)?;
    let known = known(&kasten).await?;
    let signed_in = git_host::github_token(&chat).is_ok();
    // Without a connection the name is only a first idea.
    let hub = match signed_in {
        true => hub(&app, &chat, &kasten).await.ok(),
        false => None,
    };
    let site = match &hub {
        Some(hub) => still_there(hub, known).await,
        None => known.site,
    };
    let suggested = match &hub {
        Some(hub) if site.is_none() => site::free_name(hub).await,
        _ => "pages".to_owned(),
    };
    Ok(PublishAccount {
        signed_in,
        login: hub.map(|hub| hub.login),
        suggested,
        site,
    })
}

/// The site, unless its repository is gone and nothing is on it, so that
/// another can be chosen.
async fn still_there(hub: &Hub, known: Known) -> Option<Site> {
    let site = known.site?;
    let gone = known.slugs.is_empty()
        && matches!(
            hub.look(&site.repo).await,
            Err(BackupError::NotFound { .. })
        );
    (!gone).then_some(site)
}

/// Makes the private repository `name` for the pages.
#[tauri::command]
pub async fn publish_site_create(
    app: AppHandle,
    state: State<'_, OpenVault>,
    chat: State<'_, ChatState>,
    name: String,
) -> Result<SiteSetup, BackupError> {
    let kasten = vault(&state)?;
    let hub = hub(&app, &chat, &kasten).await?;
    let _one = ONE.lock().await;
    let setup = site::create(&hub, &known(&kasten).await?, name.trim()).await?;
    settle(kasten, setup).await
}

/// Takes the repository `repo`, which the person picked, for the pages.
#[tauri::command]
pub async fn publish_site_use(
    app: AppHandle,
    state: State<'_, OpenVault>,
    chat: State<'_, ChatState>,
    repo: String,
) -> Result<SiteSetup, BackupError> {
    let kasten = vault(&state)?;
    let hub = hub(&app, &chat, &kasten).await?;
    let _one = ONE.lock().await;
    let setup = site::take(&hub, &known(&kasten).await?, repo.trim()).await?;
    settle(kasten, setup).await
}

/// Makes `repo` public: called only after the person read that everything in
/// it, and its history, can then be read by anyone, and said yes.
#[tauri::command]
pub async fn publish_site_public(
    app: AppHandle,
    state: State<'_, OpenVault>,
    chat: State<'_, ChatState>,
    repo: String,
) -> Result<SiteSetup, BackupError> {
    let kasten = vault(&state)?;
    let hub = hub(&app, &chat, &kasten).await?;
    let _one = ONE.lock().await;
    let setup = site::open_up(&hub, &known(&kasten).await?, repo.trim()).await?;
    settle(kasten, setup).await
}

/// Looks at `repo` again, after the person turned Pages on there.
#[tauri::command]
pub async fn publish_site_again(
    app: AppHandle,
    state: State<'_, OpenVault>,
    chat: State<'_, ChatState>,
    repo: String,
) -> Result<SiteSetup, BackupError> {
    let kasten = vault(&state)?;
    let hub = hub(&app, &chat, &kasten).await?;
    let _one = ONE.lock().await;
    let setup = site::take(&hub, &known(&kasten).await?, repo.trim()).await?;
    settle(kasten, setup).await
}

/// Sends what the person saw in the preview, and remembers it.
#[tauri::command]
pub async fn publish_send(
    app: AppHandle,
    state: State<'_, OpenVault>,
    chat: State<'_, ChatState>,
    send: PublishSend,
) -> Result<Item, BackupError> {
    let kasten = vault(&state)?;
    let hub = hub(&app, &chat, &kasten).await?;
    let _one = ONE.lock().await;
    put(&hub, kasten, send).await
}

/// Takes the item `id` off the site, and forgets it.
#[tauri::command]
pub async fn publish_take_back(
    app: AppHandle,
    state: State<'_, OpenVault>,
    chat: State<'_, ChatState>,
    id: String,
) -> Result<(), BackupError> {
    let kasten = vault(&state)?;
    let hub = hub(&app, &chat, &kasten).await?;
    let _one = ONE.lock().await;
    take_back(&hub, kasten, id).await
}

/// Whether what was sent last can be seen yet.
#[tauri::command]
pub async fn publish_live(
    app: AppHandle,
    state: State<'_, OpenVault>,
    chat: State<'_, ChatState>,
) -> Result<SiteLive, BackupError> {
    let kasten = vault(&state)?;
    let site = known(&kasten).await?.site.ok_or_else(no_site)?;
    let hub = hub(&app, &chat, &kasten).await?;
    site::live(&hub, &site).await
}

fn no_site() -> BackupError {
    BackupError::other("Choose a repository for the published pages first")
}

/// The site, the item to remember, and its files, checked against the vault
/// as it is now.
fn prepare(kasten: &Kasten, send: &PublishSend) -> Result<(Site, Item, Checked), BackupError> {
    let published = kasten.published()?;
    let site = published.site.ok_or_else(no_site)?;
    let id = send.id.clone().unwrap_or_default();
    let before = published.items.iter().map(|now| &now.item);
    for item in before.clone() {
        if item.id != id && item.slug.eq_ignore_ascii_case(&send.slug) {
            return Err(BackupError::other(format!(
                "“{}” is published at this address already",
                item.title
            )));
        }
    }
    if !id.is_empty() && !before.clone().any(|i| i.id == id && i.slug == send.slug) {
        return Err(BackupError::other(
            "This is not in the list of what is published any more. Look at the list again",
        ));
    }
    check::can_be_recorded(send)?;
    let source = kasten.publish_source(&send.ask)?;
    check::same_as_vault(send, &source)?;
    let read = |path: &str| {
        kasten
            .read_asset(path)
            .map_err(|err| format!("The picture “{path}” cannot go out: {err}"))
    };
    let files = check::check(send, &site.url, &read)?;
    let item = Item {
        id,
        kind: send.ask.kind,
        path: send.ask.path.clone(),
        title: send.title.clone(),
        slug: send.slug.clone(),
        subpages: send.ask.subpages,
        skip: send.ask.skip.clone(),
        listed: send.listed,
        pages: send.pages.clone(),
        pictures: check::pictures(send),
        at: String::new(),
    };
    Ok((site, item, files))
}

async fn put(hub: &Hub, kasten: Arc<Kasten>, send: PublishSend) -> Result<Item, BackupError> {
    let from = Arc::clone(&kasten);
    let (site, item, files) = blocking(move || prepare(&from, &send)).await?;
    let change = Change::Put {
        slug: &item.slug,
        files: &files,
        new: item.id.is_empty(),
    };
    send::send(hub, &site, &change).await?;
    let title = item.title.clone();
    let (at, slug) = (site.clone(), item.slug.clone());
    let kept =
        blocking(move || Ok(kasten.record_publish(&HUMAN, &item, &site, Instant::now())?)).await;
    send::remembered(&at, &slug, kept.is_ok());
    kept.map_err(|err: BackupError| {
            BackupError::other(format!(
                "“{title}” is on the web now, but the vault could not remember it: {err}. Publish it once more, so that it is in the list and can be taken back"
            ))
        })
}

async fn take_back(hub: &Hub, kasten: Arc<Kasten>, id: String) -> Result<(), BackupError> {
    let from = Arc::clone(&kasten);
    let of = id.clone();
    let (site, item) = blocking(move || {
        let published = from.published()?;
        let item = published
            .items
            .into_iter()
            .map(|now| now.item)
            .find(|item| item.id == of)
            .ok_or_else(|| BackupError::other("This is not in the list of what is published"))?;
        Ok::<_, BackupError>((published.site.ok_or_else(no_site)?, item))
    })
    .await?;
    match send::send(hub, &site, &Change::Out { slug: &item.slug }).await {
        // A repository the person deleted took its pages with it. The same
        // answer comes for one this sign-in may not see, whose pages stand.
        Err(BackupError::NotFound { message }) => {
            let page = format!("{}{}/", site.url, item.slug);
            for url in [&site.url, &page] {
                if !hub.is_off(&site.url, url).await? {
                    return Err(BackupError::NotFound {
                        message: format!(
                            "{message}, but the site is still up. Sign in with the account it belongs to, then take the page back"
                        ),
                    });
                }
            }
        }
        sent => sent?,
    }
    blocking(move || {
        kasten.forget_publish(&HUMAN, &id, Instant::now())?;
        Ok(())
    })
    .await
    .map_err(|err: BackupError| {
        BackupError::other(format!(
            "“{}” is off the web, but it is still in the list: {err}. Take it back once more",
            item.title
        ))
    })
}
