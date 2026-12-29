# Animations

Files of animations (`<name>.animation.svg`) and what is read from them, written and refused. Two readers are held to them: the vault's
(`crates/kasten-core/src/animation/`, tested in `tests/core/animations.rs`) and the app's (`packages/animation/src/file/`, tested in
`file.test.ts`). `cases.json` says what each file holds, what a change has to give byte for byte, and which files and changes are
refused. `refused/` holds files that are not animations, or are broken or hostile.
