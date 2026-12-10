//! The two layouts `arrange` offers that work out places for many nodes at once: a grid or columns, and a tree along the
//! arrows. Both only answer where each node goes; `arrange.rs` moves them (and what a moved section holds).

use std::collections::HashMap;

use super::geometry::Rect;
use super::{Canvas, field};

/// Between a row of a tree and the next, at least.
const LEVEL: i64 = 80;

impl Canvas {
    /// Where the nodes go in a tree along the arrows between them: a node
    /// below (or right of) the one its first arrow comes from, children side
    /// by side under their parent, and nodes with no arrows each their own tree.
    pub(super) fn tree(
        &self,
        items: &[(String, Rect)],
        (ox, oy): (i64, i64),
        gap: i64,
        right: bool,
    ) -> Vec<(String, i64, i64)> {
        let n = items.len();
        let at: HashMap<&str, usize> = items
            .iter()
            .enumerate()
            .map(|(i, (id, _))| (id.as_str(), i))
            .collect();
        let mut out_of: Vec<Vec<usize>> = vec![Vec::new(); n];
        let mut has_parent = vec![false; n];
        for edge in self.edges() {
            let from = field(edge, "fromNode").and_then(|id| at.get(id));
            let to = field(edge, "toNode").and_then(|id| at.get(id));
            if let (Some(&from), Some(&to)) = (from, to)
                && from != to
            {
                out_of[from].push(to);
                has_parent[to] = true;
            }
        }
        // Breadth first from the nodes nothing points at, then from any
        // left over (a ring of arrows has no start).
        let mut kids: Vec<Vec<usize>> = vec![Vec::new(); n];
        let mut seen = vec![false; n];
        let mut depth = vec![0usize; n];
        let mut order = Vec::with_capacity(n);
        let mut roots = Vec::new();
        let starts = (0..n)
            .filter(|&i| !has_parent[i])
            .chain(0..n)
            .collect::<Vec<_>>();
        for start in starts {
            if seen[start] {
                continue;
            }
            seen[start] = true;
            roots.push(start);
            let mut queue = std::collections::VecDeque::from([start]);
            while let Some(u) = queue.pop_front() {
                order.push(u);
                for &v in &out_of[u] {
                    if !seen[v] {
                        seen[v] = true;
                        depth[v] = depth[u] + 1;
                        kids[u].push(v);
                        queue.push_back(v);
                    }
                }
            }
        }
        // Across a row (`w`) and along the growth (`h`).
        let dims = |i: usize| {
            let r = items[i].1;
            if right {
                (r.height, r.width)
            } else {
                (r.width, r.height)
            }
        };
        let kids_width = |i: usize, span: &[i64]| {
            kids[i].iter().map(|&k| span[k]).sum::<i64>() + gap * (kids[i].len() as i64 - 1).max(0)
        };
        let mut span = vec![0i64; n];
        for &i in order.iter().rev() {
            span[i] = dims(i).0.max(kids_width(i, &span));
        }
        let rows = depth.iter().max().map_or(0, |d| d + 1);
        let mut row_size = vec![0i64; rows];
        for i in 0..n {
            row_size[depth[i]] = row_size[depth[i]].max(dims(i).1);
        }
        let mut row_at = vec![0i64; rows];
        for d in 1..rows {
            row_at[d] = row_at[d - 1] + row_size[d - 1] + gap.max(LEVEL / 2) * 2;
        }
        let mut place = vec![(0i64, 0i64); n];
        let mut left = 0;
        for &root in &roots {
            let mut stack = vec![(root, left)];
            while let Some((i, from)) = stack.pop() {
                let across = from + (span[i] - dims(i).0) / 2;
                place[i] = (across, row_at[depth[i]]);
                let mut next = from + (span[i] - kids_width(i, &span)) / 2;
                for &k in &kids[i] {
                    stack.push((k, next));
                    next += span[k] + gap;
                }
            }
            left += span[root] + gap * 2;
        }
        (0..n)
            .map(|i| {
                let (across, along) = place[i];
                let (x, y) = if right {
                    (along, across)
                } else {
                    (across, along)
                };
                (items[i].0.clone(), ox + x, oy + y)
            })
            .collect()
    }
}

/// A grid of the items in order: rows first, or, with `down`, each column
/// filled before the next. Columns are as wide as their widest node. With
/// `down` there are as many columns as asked for (`wide`) when there are
/// nodes enough, the first ones one node longer when they do not divide.
pub(super) fn cells(
    items: &[(String, Rect)],
    (ox, oy): (i64, i64),
    gap: i64,
    wide: usize,
    down: bool,
) -> Vec<(String, i64, i64)> {
    let n = items.len();
    let columns = wide.min(n);
    let (base, extra) = (n / columns.max(1), n % columns.max(1));
    let cell = |i: usize| {
        if !down {
            (i % wide, i / wide)
        } else if i < extra * (base + 1) {
            (i / (base + 1), i % (base + 1))
        } else {
            let j = i - extra * (base + 1);
            (extra + j / base, j % base)
        }
    };
    let (cols, rows) = if down {
        (columns, base + usize::from(extra > 0))
    } else {
        (columns, n.div_ceil(wide))
    };
    let mut col_width = vec![0i64; cols];
    let mut row_height = vec![0i64; rows];
    for (i, (_, r)) in items.iter().enumerate() {
        let (c, row) = cell(i);
        col_width[c] = col_width[c].max(r.width);
        row_height[row] = row_height[row].max(r.height);
    }
    let mut stacked = vec![0i64; cols];
    items
        .iter()
        .enumerate()
        .map(|(i, (id, r))| {
            let (c, row) = cell(i);
            let x = ox + col_width[..c].iter().sum::<i64>() + gap * c as i64;
            let y = if down {
                let y = oy + stacked[c];
                stacked[c] += r.height + gap;
                y
            } else {
                oy + row_height[..row].iter().sum::<i64>() + gap * row as i64
            };
            (id.clone(), x, y)
        })
        .collect()
}
