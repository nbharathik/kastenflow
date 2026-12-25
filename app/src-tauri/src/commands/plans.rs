//! A plan for a project, as the window shows and applies it: a proposal an
//! agent left ("Look at the plan"), or what the rules of "Tidy this project"
//! found. Reading one changes nothing; applying makes the ticked changes as
//! one commit that one Undo takes back.

use kasten_core::agent::AgentOp;
use kasten_core::plan::{Applied, Checked, Plan};
use kasten_core::{Error, Instant, Kasten, Result as Core};
use tauri::State;

use super::agents::owner;
use super::notes::{HUMAN, OpenVault};

/// The plan of the waiting proposal `id`.
fn waiting(kasten: &Kasten, id: &str) -> Core<Plan> {
    let found = kasten.proposals()?.into_iter().find(|p| p.id == id);
    match found.map(|p| p.op) {
        Some(AgentOp::Organise { plan }) => Ok(plan),
        Some(_) => Err(Error::Invalid("This proposal is not a plan".to_owned())),
        None => Err(Error::Invalid(
            "This plan no longer waits: it was applied or rejected".to_owned(),
        )),
    }
}

/// Refuses a plan where a proposal is accepted as it stands: nobody has
/// ticked anything there.
pub(crate) fn not_unseen(kasten: &Kasten, id: &str) -> Core<()> {
    match waiting(kasten, id) {
        Ok(_) => Err(Error::Invalid(
            "Look at the plan and tick what you want first".to_owned(),
        )),
        // Any other proposal, or none: the accept itself says what is wrong.
        Err(_) => Ok(()),
    }
}

/// The plan of a waiting proposal, against the vault as it is now.
#[tauri::command(async)]
pub fn check_plan(state: State<'_, OpenVault>, proposal: String) -> Result<Checked, String> {
    state.run(|k| k.check_plan(&waiting(k, &proposal)?))
}

/// What the rules would tidy in the project with this folder name.
#[tauri::command(async)]
pub fn tidy_project(state: State<'_, OpenVault>, project: String) -> Result<Checked, String> {
    state.run(|k| k.check_plan(&k.tidy_project(&project)?))
}

/// Makes the ticked changes of a waiting proposal, which is then decided, or
/// of a plan the rules made just now.
#[tauri::command(async)]
pub fn apply_plan(
    state: State<'_, OpenVault>,
    proposal: Option<String>,
    plan: Option<Plan>,
    ticked: Vec<String>,
) -> Result<Applied, String> {
    state.run(|k| {
        k.commit_edits()?;
        apply(k, proposal, plan, &ticked, Instant::now())
    })
}

fn apply(
    kasten: &Kasten,
    proposal: Option<String>,
    plan: Option<Plan>,
    ticked: &[String],
    now: Instant,
) -> Core<Applied> {
    match (proposal, plan) {
        (Some(id), None) => kasten.accept_plan(&id, ticked, &owner(), now),
        (None, Some(plan)) => kasten.apply_plan(&HUMAN, &plan, ticked, now),
        _ => Err(Error::Invalid(
            "Name a proposal or a plan to apply, one of the two".to_owned(),
        )),
    }
}

#[cfg(test)]
mod tests {
    use kasten_core::agent::Session;
    use serde_json::json;

    use super::*;

    /// A project with two pages, and an agent's plan that renames both.
    fn planned(name: &str) -> (std::path::PathBuf, Kasten, String) {
        let dir = std::env::temp_dir().join(format!(
            "kasten-app-plans-{name}-{}",
            kasten_core::ulid_at(Instant::now().millis)
        ));
        let kasten = Kasten::init(&dir, "Plans").unwrap();
        let pages = dir.join("projects/trip/pages");
        std::fs::create_dir_all(&pages).unwrap();
        for (file, text) in [
            (
                dir.join("projects/trip/_project.md"),
                "---\nid: TRIP\ntitle: Trip\ntype: project\n---\n",
            ),
            (
                pages.join("one.md"),
                "---\nid: ONE\ntitle: One\n---\nOslo by train.\n",
            ),
            (
                pages.join("two.md"),
                "---\nid: TWO\ntitle: Two\n---\nBergen by boat.\n",
            ),
        ] {
            std::fs::write(file, text).unwrap();
        }
        kasten.reindex().unwrap();
        kasten.commit_external().unwrap();
        let plan: Plan = serde_json::from_value(json!({ "project": "trip", "changes": [
            { "id": "c1", "why": "Says what it holds", "do": "rename", "path": "projects/trip/pages/one.md", "title": "Oslo" },
            { "id": "c2", "why": "Says what it holds", "do": "rename", "path": "projects/trip/pages/two.md", "title": "Bergen" },
        ]}))
        .unwrap();
        let session = Session::start("claude-code", Instant::now());
        kasten.propose_plan(&session, plan, Instant::now()).unwrap();
        let id = kasten.proposals().unwrap()[0].id.clone();
        (dir, kasten, id)
    }

    fn titles(kasten: &Kasten) -> Vec<String> {
        let mut all: Vec<String> = kasten
            .list()
            .unwrap()
            .into_iter()
            .map(|n| n.title)
            .collect();
        all.sort();
        all
    }

    #[test]
    fn a_plan_is_not_accepted_as_it_stands_and_only_what_is_ticked_is_made() {
        let (dir, kasten, id) = planned("ticked");
        let before = titles(&kasten);
        let said = not_unseen(&kasten, &id).unwrap_err().to_string();
        assert!(said.contains("Look at the plan"), "{said}");
        // Another proposal, or none, is for the accept itself to answer.
        assert!(not_unseen(&kasten, "nothing").is_ok());

        let checked = kasten.check_plan(&waiting(&kasten, &id).unwrap()).unwrap();
        assert!(checked.stands.iter().all(|s| s.refused.is_none()));
        let done = apply(
            &kasten,
            Some(id.clone()),
            None,
            &["c1".to_owned()],
            Instant::now(),
        )
        .unwrap();
        assert_eq!(done.made, ["c1"]);
        let after = titles(&kasten);
        assert!(
            after.contains(&"Oslo".to_owned()) && after.contains(&"Two".to_owned()),
            "{after:?}"
        );
        let gone = waiting(&kasten, &id).unwrap_err().to_string();
        assert!(gone.contains("no longer waits"), "{gone}");

        kasten
            .undo_commit(done.commit.as_deref().unwrap(), Instant::now())
            .unwrap();
        assert_eq!(titles(&kasten), before);
        drop(kasten);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn applying_names_one_proposal_or_one_plan() {
        let (dir, kasten, id) = planned("which");
        let plan = waiting(&kasten, &id).unwrap();
        for (proposal, plan) in [(None, None), (Some(id), Some(plan))] {
            assert!(apply(&kasten, proposal, plan, &[], Instant::now()).is_err());
        }
        drop(kasten);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
