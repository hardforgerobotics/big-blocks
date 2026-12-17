# Big Blocks

A simple coding page for blind and low-vision kids to program a LEGO SPIKE Prime hub.
A few blocks, large bold text, and every action announced out loud.

**Open it:** https://hardforgerobotics.github.io/big-blocks/

Made by HardForge Robotics, FIRST LEGO League team 71001.

## What you need

- Chrome or Edge on a computer (Windows, Mac or Chromebook). Safari and iPad do not support Bluetooth from a web page.
- A SPIKE Prime hub with [Pybricks firmware](https://code.pybricks.com/).
- For driving blocks: two motors. The default is left motor on port A and right motor on port B; change this in SETUP.

## How to use it

1. Turn the hub on. Close any other tab or app that is connected to it.
2. Build a program, then press **RUN**. The first time, pick your hub in the list and press Pair.
3. The robot does each step in order, and the page says each step as it happens.

A program with only **beep** blocks runs with no motors plugged in, which makes a good first test.

## Three views

- **List view** is for screen readers and keyboard. The program is a plain list of steps.
- **Block view** is for low vision. Large blocks you can press or drag.
- **Drive view** has buttons that move the robot right away.

Press **HELP** on the page for the keyboard keys.

## Screen readers

Every action is announced through a live region, so NVDA or VoiceOver reads it in your own voice.
The page also has its own voice. If you hear two voices, press **VOICE** to turn the page voice off.

## If the voice goes silent

Chrome's speech engine can jam, most often on a Mac. The page shows a yellow notice when it does.
Quit Chrome completely and open it again. Your program is saved.

## Privacy

Nothing is sent to a server. Programs are saved only in your own browser.

## Feedback

This is an early version and we would like to hear what works and what does not.
Please open an issue on this repository.

## Credits

Big Blocks uses these open-source projects. Their licences are in `vendor/licenses/`.

- [Blockly](https://github.com/google/blockly) by Google, Apache License 2.0
- [mpy-cross](https://github.com/pybricks/pybricks-micropython) by The Pybricks Authors, MIT License
- [Atkinson Hyperlegible](https://www.brailleinstitute.org/freefont/) by the Braille Institute, SIL Open Font License

It talks to the hub using the open [Pybricks](https://pybricks.com/) Bluetooth protocol. Big Blocks is not made by or affiliated with Pybricks or the LEGO Group.
