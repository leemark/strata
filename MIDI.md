# Playing Strata with MIDI

[Open the studio](https://leemark.github.io/strata/) · [Pad sounds](#play-a-synth-pad) · [Controller reference](#controller-reference) · [Troubleshooting](#troubleshooting)

## Play your first part

Connect the controller by USB, open the studio in desktop Chrome or Edge, and press **M → Connect MIDI**. Allow the browser to use MIDI. Click **Open pads** and play. The on-screen pads also work with a mouse or multi-touch, with no controller or permission needed.

**Try this with two controllers.** Set the Push or Launchpad to **Play on → Selected track**, then set the Launchkey to **Play on → 3 · Bass** in the First Light session. Keep its pad action on **Drums**. The grid plays the selected synth, the keyboard stays on bass and the Launchkey pads trigger the kit. In Pads, press **R** to record all three parts into separate sequencer tracks. Session records one clip at a time. Open **Sequencer** to edit the individual notes.

**MIDI → Devices** shows all detected inputs. Green indicators mean the input is enabled. The check mark selects the port whose settings you are editing. Play a note to see its channel, raw note number, velocity and destination. Set **Controller layout** manually or select **Identify pads** and tap the two bottom corners from left to right. Matching a known pattern applies that layout. Launchkey identification also sets the pad channel.

<details>
<summary>See the MIDI panel with simulated controllers</summary>

![MIDI devices panel showing a note received from a simulated Push 2](screenshots/midi.png)

</details>

### The grid

| Mode | How to play |
| --- | --- |
| **Notes** | Pick the root, scale and octave. The bottom left is the lowest note. Moving right advances one scale degree. Moving up advances three degrees in a seven-note scale, two in a pentatonic scale or five semitones in chromatic mode. The repeated notes let you keep the same hand shapes in different keys. |
| **Chords** | The bottom row plays triads. Move up through first inversion, second inversion and seventh chords. The upper four rows repeat one octave higher. Each chord records as separate pitches. Use a polyphonic patch or turn on the arpeggiator. |
| **Drums** | Each column is one sound. The bottom row is loudest and the top row is softest. Hit strength also affects the result. Strata selects the existing kit or creates a drum track if there is space. |
| **Steps** | Rows are pitches or drum voices, and columns are sixteenths. Tap a cell to add or remove a note. A and B are the first and second halves of a bar. Use the arrows to change pages. Follow tracks the playhead during playback. Leave Pads to return hardware to note entry. |

**Snap keys** also moves notes from the typing keyboard, on-screen piano and standard MIDI keys to the nearest pitch in the scale. Equal distances resolve downward. The grid always follows its displayed scale. **Hold** latches notes and **Arpeggiator** cycles through held pitches. Set the arp direction and rate in Synth.

### Play a synth pad

[Open the 20 pad sounds](https://leemark.github.io/strata/#pad-sounds). Press **▶** to compare sounds with the same chord, then select **Velvet Tape** and **Done**. Choose **Pads → Chords**, hold the bottom-left pad and step through presets 017–032 with the left and right arrows. Try **Slow Cinema** with a long hold to hear its full attack.

To control the added harmonic layer, open **Synth → Oscillator** on a textured preset. Press **Shift + M**, select **Blend**, **Motion** or **Rate**, then turn a controller knob and choose **Done**. The mapping works on synth tracks with a texture enabled. It takes precedence over the knob’s usual assignment until you remove it under **MIDI → Controls**.

### Blend two pads with Push 2

[Open the layer editor](https://leemark.github.io/strata/#layers) and choose **Velvet Tape + Cathedral**. With Push 2 connected, choose **Pads → Chords** and hold the bottom-left pad. Turn **encoder 7** (second from the right in the row of eight) to move from the warm triangle on A to the choir on B. Watch the two percentages on screen. Both synth voices keep playing through the fade.

| Push 2 control | Result on the assigned synth track |
| --- | --- |
| Shift + Layout | Add a suggested B to the current sound, bypass B or restore B at its previous blend |
| Encoder 7 · CC 77 | Counterclockwise toward A, clockwise toward B. With B off, adjust chorus |
| Shift + encoder 7 | Change chorus while B is on |
| Left / Right | Choose another pad for A while keeping B |
| Shift + Left / Right | Choose another pad for B while keeping A |

Click the **A** or **B** letter to choose which sound to edit with the other synth controls. Track volume stays on encoder 8. **Shift + Device** opens or closes the effects rack. While the rack is open the encoders control its delay and reverb. Learned assignments take priority over defaults. If encoder 7 is already assigned, remove that mapping in **MIDI → Controls** or use **Shift + M** to learn the pad blend fader on another encoder. The Blend control under Oscillator changes a single sound's harmonics.

In Session, turn encoder 7 during clip playback to rebalance the two pads. Recorded clips contain one set of notes. The project saves the current blend value, without a timeline of encoder movements. The Launchkey's seventh performance knob also follows the blend when B is enabled.

## Session and effects

Open [Session](https://leemark.github.io/strata/#session) or press the controller’s **Session** button. The upper-left pad is the first track’s first slot. Columns are tracks and rows are scenes. Right-edge buttons launch the corresponding row. A filled pad launches or stops one clip. Tap a queued pad again to cancel the launch. Empty slots in a launched row stop those columns.

1. Choose the loop length on screen or with the controls below.
2. Press an empty pad. When stopped, wait for the four-beat count-in if enabled. During playback, wait for the next bar. For synths and drums, the grid you used switches to the instrument for the take. Play your part. Other grids can keep launching clips.
3. The take loops and the grid returns to launching. To layer notes, use **… → Overdub notes**. To capture a microphone or interface, set **Input → Mic or interface** on that track first. Use headphones. Audio takes leave the grid in launch mode.
4. For a two-controller performance, use the pad-mode menu at the bottom of Session to put one controller on **Play instrument** and the other on **Launch clips**. A regular keyboard continues sending notes. Use the on-screen **Session** tab if the controller reserves the hardware button.

When **Pad lights** is enabled, filled pads are lit, playing pads turn green, recording pads turn red and pending changes blink. Exact colors depend on the device. Launchpad User 1 can change the physical layout on some models. Switch the controller back to the matching layout, then choose **Play instrument** in the app.

| Action in Session | Push 2 | Launchpad with Session and User buttons |
| --- | --- | --- |
| Launch clips / play instrument | Session / Note | Session / User 1 |
| Open Steps | Shift + Session | Hold Session and press User 1 |
| Launch a scene | Right-side button for the row | Right-side button for the row |
| Stop a track at the next launch boundary | Shift + pad, or upper display button 1–8 | Hold Session and tap a pad |
| Stop all clips at the next launch boundary | Shift + Stop | Hold Session and press a scene button |
| Choose a loop length | Fixed Length to advance, Shift + Fixed Length to go back | Hold Session with left / right |
| Select a slot without triggering it | Select + pad | Open the slot menu |
| Record in the next empty slot | New | Press an empty pad |
| Toggle count-in | Shift + Record | Count-in switch on screen |
| Duplicate the selected clip | Duplicate | Slot menu → Duplicate clip |

Open [Mixer effects](https://leemark.github.io/strata/#effects) with **FX** on a channel strip, **Effects** in Session, **Shift + F**, or **Shift + Device** on Push. Select a channel, soundscape or the master in the rack. The eight Push 2 encoders (CC 71–78) or Launchkey knobs (CC 21–28) then follow the controls from left to right.

| Knobs | 1 / 5 | 2 / 6 | 3 / 7 | 4 / 8 |
| --- | --- | --- | --- | --- |
| 1–4 · Delay | Mix | Division or milliseconds | Feedback | Tone |
| 5–8 · Reverb | Mix | Decay | Pre-delay | Tone |

Keep launching from the grid and scene keys in Mixer while Session plays. Stop and rewind to return to instrument pads in Mixer. Close the rack for normal performance controls. **MIDI Learn** assignments take priority over defaults. Learn a strip knob to keep it assigned to that mixer position, or a rack knob to follow the selected effects channel. Slot, track-stop and scene buttons can also be learned.

## Controller reference

### Ableton Push 2

With Ableton Live closed, use the **Live** port, usually the first MIDI port. If Live is running, press **User** in Live and use the **User** port, often called MIDIIN2. Release that port in Live if it is busy. Pressing User without a host does not change the operating mode by itself.

| Control | Strata action |
| --- | --- |
| 8×8 pads | Notes 36–99, starting in the bottom-left corner. Encoder touch notes are ignored. |
| Encoders 1–8 | Cutoff, resonance, attack, release, reverb, delay, chorus and track volume. [With a second pad](#blend-two-pads-with-push-2), encoder 7 controls the blend and Shift + 7 controls chorus. On a drum track, encoders 3 and 4 control tune and pan. Turn the encoders to move from the existing value. |
| Tempo, Swing, Master | Project BPM, sixteenth swing and output volume |
| Note, Layout, Session | Play the instrument, alternate Notes / Chords, or open Session. Shift + Session opens Steps. On drums, Layout alternates Drums / Steps. |
| Octave and Page arrows | Change pad octave or step page |
| Lower row under the display | Select tracks 1–8 |
| Left / right, up / down | Previous / next preset, previous / next track |
| Play, Stop, Record | Play or pause, stop and rewind, start or finish recording |
| Metronome, Tap Tempo, Mute, Solo | Toggle the click, set tempo by tapping, mute or solo the targeted track |
| Device, Mix, Clip, Scale | Open Synth, Mixer, Sequencer or Pads |
| Undo, Shift + Undo | Undo or redo an edit |

For optional lighting choose the matching **Pad lights** output. The grid and selected buttons receive standard MIDI LED messages. The Push display and firmware settings are outside the scope of Web MIDI control in this app. The browser is the instrument display.

### Novation Launchpad

| Hardware or template | Layout | Bottom-left / bottom-right notes |
| --- | --- | --- |
| Launchpad, Launchpad S, Mini MK1 and Mini MK2 | Default X–Y | 112 / 119 |
| Full-size Launchpad MK2 | Session or User 2 | 11 / 18 |
| Launchpad X, Mini MK3 and compatible Pro layouts | Programmer mode on the regular MIDI port | 11 / 18 |
| Launchpad MK2 User 1 | Split drum rack | 36 / 71 |
| Generic linear 8×8 | Eight notes per row | 36 / 43 |

On the original X–Y layout, up and down change octave, left and right change preset. Session opens the clip grid, User 1 plays the instrument, User 2 opens Chords and Mixer opens the mix. Hold Session and press User 1 to edit steps. Use MIDI Learn to assign side buttons to your own actions, such as toggling a soundscape. Newer models can reserve buttons for device modes.

### Novation Launchkey

Use the regular **MIDI** port in Basic or standalone mode. The secondary InControl or DAW input starts off. The split drum layout uses notes 36–39 and 44–47 on the bottom row, and 40–43 and 48–51 on the top row. Choose **Sequential pad notes** for templates that use 36–51 in order.

- **Drums** targets the first drum track. With space available, the first pad strike outside the setup panel can create a kit without changing the keyboard's selected synth.
- **Follow pad grid** plays the lower two rows of the current grid.
- **Raw notes** treats the pads like the rest of the keyboard. This is useful for custom templates.

The pad channel defaults to 10. If the monitor reports a different channel, match it in the panel. Use separate channels for keys and pads so Strata can distinguish overlapping notes.

On the standard MK2 map, knobs CC 21–28 follow the eight Performance controls. CC 41–48 set track volumes, CC 7 controls the master, CC 102/103 change tracks and CC 112/113 step through presets. CC 114–117 operate Stop, Play, Loop and Record. On other generations and custom templates, use **MIDI Learn** for controls that send different numbers. For a full-size Launchkey MK2 with a recognized InControl output, Strata can send optional Basic-mode pad lights on channel 16. The InControl input can remain off.

### Other controllers and custom mappings

Choose **Keyboard · raw notes** to play pitches directly. Strata accepts note on/off, note-on at zero velocity, velocity, ±2-semitone pitch bend, modulation (CC 1), sustain (CC 64), and optional pressure-to-vibrato. Poly pressure uses the strongest active note on the channel to set track vibrato. The four velocity curves range from touch-sensitive to fixed. Transpose changes keyboard pitches by up to two octaves. Drum tracks accept the kit's General MIDI pitches and common aliases.

| Generic CC | 7 | 10 | 71 | 72 | 73 | 74 | 91 | 93 | 94 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Control | Volume | Pan | Resonance | Release | Attack | Cutoff | Reverb | Chorus | Delay |

**MIDI Learn** starts with **Shift + M** or **MIDI → Controls → Start MIDI Learn**. Select a highlighted control and move a hardware knob for a continuous value, or press a button or pad for a switch. You can also right-click a control while connected. Repeat or choose **Done**. A learned mapping takes priority over that controller's defaults. Remove a mapping under Controls to restore the default. Sustain and channel-mode messages are reserved.

- Enable **Soft takeover** to wait until an absolute knob reaches the current value. The footer displays the pickup value.
- Enable **Relative** for two's-complement endless encoders. Push 2 encoders use this automatically.
- Use **Play on** to follow the selection, target a fixed track number, or route channels 1–8 to tracks 1–8 and channel 10 to the first drum track. Mixer and imported sound mappings follow slot numbers. If you reorder or replace tracks, check the assignments.
- Controller preferences, mappings and pad settings stay in this browser, separately from project files. **Reconnect on startup** only runs when the browser reports that permission is already granted. Click once to enable audio if prompted. LED output is opt-in for each session. Strata requests no system-exclusive access.

## Troubleshooting

- **No MIDI button response or permission denied** — open the [HTTPS app](https://leemark.github.io/strata/) directly, check the site's MIDI permission in desktop Chrome or Edge, then reconnect. Some embedded or local-file contexts restrict Web MIDI.
- **No port or no sound** — use a USB data cable, close software using the port, and check that the input is enabled. Watch the incoming note, channel and track. Check mute, solo, track volume and master volume. Select Notes or Chords to leave step editing.
- **Wrong notes** — use Identify pads, check the physical controller's mode, or set the layout manually. Select the regular MIDI port for keyboard notes. Disable redundant inputs if the same action arrives twice.
- **Stuck notes** — press **Shift + Esc** or choose **Stop all sounds**. Disconnecting an input releases its notes and pedals separately. Keep the studio in a foreground tab during performance.

The automated tests exercise these MIDI messages with simulated input and output ports. Exact port names, pad colors and mode selection can vary by operating system and firmware.

### Manufacturer references

[Ableton Push 2 interface](https://github.com/Ableton/push-interface/blob/main/doc/AbletonPush2MIDIDisplayInterface.asc) · [Push 2 control map](https://github.com/Ableton/push-interface/blob/main/doc/Push2-map.json) · [Launchpad](https://downloads.novationmusic.com/novation/launchpad-mk1/launchpad) · [Launchpad MK2](https://downloads.novationmusic.com/novation/launchpad-mk2/launchpad-mk2) · [Launchkey MK2](https://downloads.novationmusic.com/novation/launchkey-mk2/launchkey-49-mk2) · [Launchkey MK3](https://downloads.novationmusic.com/novation/launchkey-mk3/launchkey-49-mk3)
