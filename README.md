# Strata

[**Open Strata**](https://leemark.github.io/strata/) · A browser studio for playing synths, layering ambience and arranging short pieces.

![Strata with the Solar Drift patch, full synthesizer controls and keyboard](screenshots/strata.png)

[Play a pad sound](#play-a-pad-sound) · [Layer two pads](#layer-two-pads) · [Record a loop](#record-a-loop) · [Mixer effects](#mixer-effects) · [Connect a MIDI controller](#connect-a-midi-controller) · [Hardware mappings](MIDI.md#controller-reference) · [Run locally](#run-locally)

<details>
<summary>See the soundscape mixer</summary>

![Soundscape controls for rain, ocean, forest, fire, alpine wind and night ambience](screenshots/soundscapes.png)

</details>

## First session

Press **Play** to hear *First Light*, an editable four-track session. Open the project menu next to the Strata logo and choose **New project** for a blank session.

- **Synth** has 32 factory patches, including [20 pads](https://leemark.github.io/strata/#pad-sounds), plus three drum kits and room for your own presets. Play the keys with a mouse, touch, the typing keyboard or a Web MIDI controller. Drag a knob up to turn it, hold Shift for smaller adjustments, click the displayed value to type, or double-click the knob to reset it.
- **Pads** gives you a playable 8×8 grid. Choose a root and scale, play one-finger chords, finger-drum or program steps. The eight Performance knobs mirror the hardware assignments.
- **[Session](https://leemark.github.io/strata/#session)** launches loops and scenes. Record synth, drum or audio clips directly into the grid.
- **Soundscapes** blends six ambient loops. Add a local recording by dropping it onto this view or choosing **Import audio**. Trim, crossfade, reverse and adjust its speed without changing the original file.
- **Sequencer** records notes on a sixteenth-note grid. Draw and drag notes, resize them from the right edge or program a drum pattern. A project supports up to eight instrument tracks and 32 bars.
- **[Mixer](https://leemark.github.io/strata/#mixer)** controls pan, mute, solo, gain, delay and reverb for each track and enabled soundscape. The master strip has its own effects and output level.

| Key | Action |
| --- | --- |
| Space | Play or pause |
| R | Start or finish recording |
| V | Open Session |
| Shift + F | Open or close the effects rack |
| M | Open MIDI devices |
| Shift + M | Start or finish MIDI Learn |
| Shift + Esc | Stop all sounds and reset performance controls |
| A S D F G H J K | White keys, or drum pads on a drum track |
| W E T Y U | Black keys |
| Z / X | Move the playing range down / up one octave |
| Ctrl or Cmd + Z | Undo |
| Ctrl or Cmd + Shift + Z | Redo |
| Ctrl or Cmd + S | Save locally |
| Ctrl or Cmd + E | Export |
| Esc | Close a dialog or stop playback |
| ? | Show keyboard shortcuts |

## Play a pad sound

[Open the pad bank](https://leemark.github.io/strata/#pad-sounds) or choose **Presets → Pad** on a synth track. Press **▶** to hear an isolated chord without changing your track. Press it again to stop. Select the **name** to load that sound, then choose **Done**. Use the heart to collect favorites.

![Strata’s Pad category with independent preview, load and favorite controls](screenshots/pad-sounds.png)

| Try | Sound |
| --- | --- |
| Velvet Tape, Golden Hour | Warm analog tones, from a soft triangle to a wide saw |
| Cathedral, Hushed Voices | A distant choir and a quieter, closer vocal texture |
| String Tide, Slow Cinema | Bowed attacks and long orchestral swells |
| Ice Floes, Pearl Dust | Glassy octaves and soft bells with stereo echoes |
| Low Orbit, Deep Woods | An octave beneath the played note for deeper chords |
| Night Ferry, Pipe Dream | Dark brass and hollow organ tones |
| Sun Veil, Daybreak | Airy harmonics and a soft flute tone |
| Soft Pulse, Star Trails | A moving filter and bright, alternating echoes |

On **Synth**, open **Oscillator** to choose one of eight harmonic textures. **Blend** balances the main waveform and the added layer. **Motion** gently shifts its pitch and sweeps the filter. **Rate** sets the speed in Hz. Hold a chord as you adjust them. Select **Off** for the original oscillator pair, or use the reset arrow to restore the preset’s texture. Choose **Presets → Save preset** to keep a variation.

<details>
<summary>See the oscillator texture controls</summary>

![The Oscillator menu with eight harmonic textures and the Blend, Motion and Rate knobs](screenshots/texture.png)

</details>

On **Pads**, choose **Chords** and hold a pad for a few seconds. The 16 new sounds are adjacent in slots 017–032, so the preset arrows on Push 2 or Launchpad step through the bank. To play from a computer keyboard, hold **A + D + G**. You can assign the three texture knobs with **MIDI Learn**.

## Layer two pads

[Open Layers](https://leemark.github.io/strata/#layers) or press **Layers** next to Presets in Synth or Pads. Select **Velvet Tape + Cathedral** for a warm pad with a choir behind it. To keep the current sound on A, choose a second pad from the **B** menu instead. The menus include single sounds from your custom library.

![The Strata display with Velvet Tape on A, Cathedral on B and the crossfader at 42 percent](screenshots/layers.png)

1. Press **Preview** or hold a chord. Move the fader left for A or right for B. Double-click it to center the blend. The percentages show fader position. The equal-power curve keeps the middle of the fade full.
2. On [Push 2](MIDI.md#blend-two-pads-with-push-2), turn **encoder 7** above the display. Use the left and right arrows for A or hold Shift with those arrows for B. **Shift + Layout** adds a second pad or switches it off and on. Close the effects rack to return the encoders to the instrument.
3. Click the **A** or **B** letter to edit that sound's oscillator, envelope, filter and effects. Open the name beside it to choose a different pad. In the Mixer effects rack, open the channel menu and choose the sound to edit.
4. Choose **Save pair** to store both sounds and the balance together. Use the power button to hear A alone while keeping your settings. The × button removes B. Choosing a full preset from **Presets** replaces the instrument.

Both sounds play the same notes on one track. Session and the sequencer record one set of notes. They save the current blend with the patch. Moving the fader live does not record automation. A WAV bounce includes the mix and both release tails. Audio clips on that track keep their own level and use A's effects.

## Record a loop

[Open Session](https://leemark.github.io/strata/#session) or press **V**. Each column is a track and each row is a scene. Try **First Light** in the Scenes column to start all four parts. Tap a colored clip to launch or stop it. Tap again while it is queued to cancel. The **Launch** setting determines when a change happens. Launching a whole scene stops any tracks with an empty slot in that row.

![Strata Session with clips, eight scenes and track controls](screenshots/session.png)

1. Select a track and set **Length** to 1, 2, 4, 8 or 16 bars. Press an empty slot. With **Count-in** on, a stopped transport counts four beats. During playback recording begins on the next bar.
2. Play notes with the pads, MIDI, or the computer keys. Each take records one track. The clip starts looping when the take ends. **Finish** closes a new loop at the end of the current bar. **Cancel** discards the take.
3. Use the slot’s **…** menu to overdub notes, duplicate or rename a clip, import audio or clear the slot. **Stop all** follows the launch timing. The transport’s square stops immediately and rewinds.
4. Open **Effects** to shape the selected channel while launching clips. Instruments and effects stay editable. Switch to Mixer to see all channel strips while the clips continue. During Session playback, your grid can still launch clips and scenes in Mixer.

For a microphone or interface, use **+ Track → Audio input** or select an existing track and choose **Input → Mic or interface**. Click **Check input** and allow microphone access. Select a device and stereo, input 1 or input 2, check the meter, then click **Done**. Wear headphones for the click. The input is recorded dry and never fed to your speakers. Strata releases the microphone when the check or take ends. Input choices stay in this open project until you reload or change projects.

Use the slot menu to copy notes between Session and the sequencer. **Send mix to sequencer** replaces the piano roll with the playing note clips. It leaves the Session grid in place and supports Undo. For audio or mixed scenes, export a WAV. Audio loops fit the chosen number of bars by changing playback speed and pitch together.

## Mixer effects

[Open the effects rack](https://leemark.github.io/strata/#effects) or choose **Mixer → FX** on a strip. Drag **Delay** or **Reverb** on the strip for a quick change. Choose **Wide echoes** or **Glass hall** from **FX presets** to hear an example. **Bypass** lets you compare with the dry channel. The reset arrow clears delay and reverb while keeping the synth chorus setting. A synth preset saves its effects with the instrument, so changing patches also loads that patch’s effects. Master and soundscape settings stay in the project.

![Strata Mixer showing separate channel controls, stereo levels and the delay and reverb rack](screenshots/mixer.png)

- **Delay** syncs to tempo, including dotted (D) and triplet (T) values. Turn Sync off to set 10–2,000 ms directly. Feedback controls how long repeats last, Tone softens high frequencies and Ping-pong alternates left and right.
- **Reverb** has six decay times from 0.5 to 8 seconds. Pre-delay separates the dry attack from the reflections. Turn Tone down for a darker room.
- Both effects have their own power switches. Track effects follow that channel’s level. A separate **Master → FX** rack processes the full mix. On phones, tap the Delay and Reverb tabs to switch panels.
- Use **Shift + F** in Session to open effects without leaving the grid. With the rack open, the Push 2 or Launchkey’s first four knobs control delay and the next four control reverb. See [hardware controls](MIDI.md#session-and-effects) for the order.

## Connect a MIDI controller

1. Plug in your controller. Open [Strata](https://leemark.github.io/strata/) directly in desktop Chrome or Edge. Select **MIDI → Connect MIDI** and allow access. Every enabled input can play at once.
2. Pick your input to edit its settings. Tap a pad and check the note and channel in the monitor. If the layout looks wrong, choose **Identify pads** and tap the bottom-left and bottom-right corners of the pad grid. A manual layout selector is also available.
3. Choose **Open pads**. Orange pads mark the root. Start with **Notes** or **Chords**, then press **R** to record. In **Steps**, each tap edits the sequencer directly. Use **Ctrl/Cmd + Z** to undo.
4. To assign a control, press **Shift + M**, click a highlighted knob or button and move its hardware counterpart. Select **Done** or press **Esc** to finish. Try assigning a Launchpad side button to a soundscape and a knob to its level.

![Strata performance pads showing C major and the eight performance knobs](screenshots/pads.png)

| Controller | Start here |
| --- | --- |
| Ableton Push 2 | With Live closed, use the Live port. With Live running, switch to User mode and use the free User port. Press Session to launch clips, Note to play or Shift + Session for Steps. |
| Original Launchpad, S, Mini MK1 or Mini MK2 | Use the standard X–Y layout. The bottom-left pad sends 112. Press Session to launch clips or User 1 to play. |
| Launchpad MK2, X or Mini MK3 | Choose the matching RGB grid layout. On X or Mini MK3 use Programmer mode. The bottom-left pad sends 11. |
| Launchkey with pads | Enable the regular MIDI input. Leave the keys on a synth and set the pads to Drum mode, normally on channel 10. Strata sends the pads to the first drum track and adds one on the first drum hit if there is room. |

[The controller guide](MIDI.md) covers supported layouts, optional lights, mapping defaults and troubleshooting. Device settings and mappings stay in this browser. Selecting a controller edits its settings without disabling the others. Pad lights require a separate, explicit output selection each time.

## Keep your work

Sessions, presets and imported recordings are stored in this browser. No account is required. The app processes audio locally. It does not upload project files or recordings to GitHub. The six built-in soundscapes are downloaded from this site as needed.

**Export → Project** saves an editable `.strata.json` file, including Session clips, effects and original audio for recorded loops and imported layers. Use **Import project** on another device or site to restore it. Export a backup before clearing site data, changing browsers or leaving a private browsing session.

- **WAV** renders the sequencer, a scene or the playing clips as 16-bit stereo audio at 44.1 or 48 kHz, with optional repeats and effects tails. Mute and solo affect the bounce. Turn off **Include release and effects tail** for an exact bar-length loop. With it on, the dialog shows the calculated duration including up to 24 seconds of decay.
- **MIDI** exports the selected source’s notes, velocity, tempo and swing. Audio clips and effects are excluded. Assign instruments in your destination DAW.
- **Audio files** can be 150 ms to two minutes long and up to 24 MiB each. Six imported soundscape layers and the Session grid share a 48 MiB project limit. Duplicated clips share their original file. WAV and MP3 are good choices. Other codecs depend on browser support.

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
npm run test:layer-audio
npm run build:pages
npm run test:pages
```

The last command runs the built site under `/strata/` on an ephemeral localhost port and exercises desktop and touch controls, playback, note recording, simulated Push 2, Launchpad and Launchkey ports, MIDI Learn, device removal, multi-touch pads, clip launching, simulated microphone capture, sample import, project round trips and exports. The effects checks measure timing, stereo placement, decay and bypass in exported WAV files. It uses Chromium at `/usr/bin/chromium` by default. Set `CHROME_PATH` for another installation. Run `npm run test:midi` with the dev server running for just the controller and pad checks. Use `npm run test:session`, `npm run test:effects` or `npm run test:pad-sounds` for targeted checks. With Strata running, `npm run render:pads` verifies each new pad through the WAV exporter and writes a sustained middle C (MIDI 60) for every patch to `test-results/pad-samples/`. Set `APP_URL` to exercise another build. The tests simulate Web MIDI ports, notes and LED messages. Final hardware behavior depends on the controller, firmware and port selection.

`npm run test:layer-audio` checks both endpoints, held chords, note release and audio-clip isolation at 44.1 and 48 kHz. Run `npm run test:layers` against the studio for the layer editor and Push 2 controls.

Commit the source and rebuilt `docs/` files, then run `git push origin main`. To deploy, run `npm run publish:pages`. This manual command checks that the working tree is clean and `main` is up to date. It publishes the committed `docs/` tree as a new commit on `gh-pages` without force-pushing. If the deployed tree is unchanged, it skips the push.

[Check the latest Pages build](https://github.com/leemark/strata/actions) before sharing the update.

## Implementation

React, TypeScript and Vite provide the interface. Web Audio handles synthesis, percussion, effects, meters and offline rendering. Project metadata uses localStorage and imported audio uses IndexedDB. All fonts, icons and sounds are served locally. The six ambient sound effects were generated for this project with OpenAI Sound and prepared as loops. Dependency credits and license texts are in [third-party notices](public/third-party-notices.txt).
