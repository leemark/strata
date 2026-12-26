# Strata

[**Open Strata**](https://leemark.github.io/strata/) · A browser studio for playing synths, layering ambience and arranging short pieces.

![Strata with the Solar Drift patch, full synthesizer controls and keyboard](screenshots/strata.png)

<details>
<summary>See the soundscape mixer</summary>

![Soundscape controls for rain, ocean, forest, fire, alpine wind and night ambience](screenshots/soundscapes.png)

</details>

## First session

Press **Play** to hear *First Light*, an editable four-track session. Open the project menu next to the Strata logo and choose **New project** for a blank session.

- **Synth** has 16 factory patches, three drum kits and room for your own presets. Play the keys with a mouse, touch, the typing keyboard or a Web MIDI controller. Drag a knob up to turn it, hold Shift for smaller adjustments, click the displayed value to type, or double-click the knob to reset it.
- **Soundscapes** blends six ambient loops. Add a local recording by dropping it onto this view or choosing **Import audio**. Trim, crossfade, reverse and adjust its speed without changing the original file.
- **Sequencer** records notes on a sixteenth-note grid. Draw and drag notes, resize them from the right edge or program a drum pattern. A project supports up to eight instrument tracks and 32 bars.
- **Mixer** controls pan, mute, solo and gain for each instrument and enabled soundscape. The master fader controls the stereo output.

| Key | Action |
| --- | --- |
| Space | Play or pause |
| R | Start or finish recording notes |
| A S D F G H J K | White keys, or drum pads on a drum track |
| W E T Y U | Black keys |
| Z / X | Move the playing range down / up one octave |
| Ctrl or Cmd + Z | Undo |
| Ctrl or Cmd + Shift + Z | Redo |
| Ctrl or Cmd + S | Save locally |
| Ctrl or Cmd + E | Export |
| Esc | Close a dialog or stop playback |
| ? | Show keyboard shortcuts |

## Keep your work

Sessions, presets and imported recordings are stored in this browser. No account is required. The app processes audio locally. It does not upload project files or recordings to GitHub. The six built-in soundscapes are downloaded from this site as needed.

**Export → Project** saves an editable `.strata.json` file, including the original audio for imported layers. Use **Import project** on another device or site to restore it. Export a backup before clearing site data, changing browsers or leaving a private browsing session.

- **WAV** renders the mix as 16-bit stereo audio at 44.1 or 48 kHz, with optional repeats and effects tails. Mute and solo affect the bounce.
- **MIDI** exports all note tracks, velocity, tempo and swing. Assign instruments in your destination DAW.
- **Imported audio** can include up to six recordings per project, each 150 ms to two minutes and up to 24 MiB, with a combined limit of 48 MiB. WAV and MP3 are good choices. Other codecs depend on browser support.

For MIDI input, open the MIDI panel and allow access in a browser that supports Web MIDI over HTTPS or localhost. Use a foreground tab for the most reliable live playback.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

The development server listens at http://localhost:3000. Run `npm run build` for a static `dist/` directory, or `npm run build:portable` for a self-contained `Strata.html` file with sounds and fonts embedded. Run `npm run test:portable` to exercise the single-file version with external requests blocked.

## GitHub Pages

GitHub Pages serves the **root of `gh-pages`**. Its contents match the static `docs/` directory on `main`. The build uses relative URLs and a `.nojekyll` file, with no server-side dependencies.

To prepare a release, run the checks on `main` in a full clone.

```sh
npm test
npm run build:pages
npm run test:pages
```

The last command runs the built site under `/strata/` on an ephemeral localhost port and exercises desktop and touch controls, playback, note recording, simulated MIDI input and device removal, sample import, project round trips and exports. It uses Chromium at `/usr/bin/chromium` by default. Set `CHROME_PATH` for another installation. Tests write only to `test-results/`.

Commit the source and rebuilt `docs/` files, then run `git push origin main`. To deploy, run `npm run publish:pages`. This manual command checks that the working tree is clean and `main` is up to date. It publishes the committed `docs/` tree as a new commit on `gh-pages` without force-pushing. If the deployed tree is unchanged, it skips the push.

[Check the latest Pages build](https://github.com/leemark/strata/actions) before sharing the update.

## Implementation

React, TypeScript and Vite provide the interface. Web Audio handles synthesis, percussion, effects, meters and offline rendering. Project metadata uses localStorage and imported audio uses IndexedDB. All fonts, icons and sounds are served locally. The six ambient sound effects were generated for this project with OpenAI Sound and prepared as loops. Dependency credits and license texts are in [third-party notices](public/third-party-notices.txt).
