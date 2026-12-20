# Unstuck

[Try the live website](https://ifrazzz.pythonanywhere.com/)

Unstuck is my first web project, built for the 2026 Nirman Lab exhibition at Terna Engineering College. I wanted to help students who sit down to study and feel stuck before they even start.

## What you can do

- **Focus Room** — Write a plan, choose a 25, 30, 45 or 50-minute session and schedule breaks.
- **Breathe & Reset** — Follow a guided box breathing exercise or take a short break with Sudoku or Memory Match.
- **My Journal** — Write, edit, search and delete reflections. Entries stay in the current browser's local storage. Clearing site data removes them.
- **Sound mixer** — Combine ambient sounds and adjust each track's volume independently on the live site.

## Run locally

With Python 3.12 installed, open a terminal in the project folder. These commands use Windows PowerShell.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-flask.txt
.\.venv\Scripts\python.exe flask_app.py
```

Open [localhost](http://127.0.0.1:5000/) in your browser.

The audio recordings are excluded from this repository. Local playback needs your own authorized files under `static/audio/`, matching the paths in `static/js/audio-mixer.js`. The QR code opens the hosted demo.

## How it works

Flask maps eight URLs to HTML templates. The browser runs the timers, games, sound mixer and journal using JavaScript. CSS handles the layout and animations. The live demo runs on PythonAnywhere.

## Credits

**Ifraz Khan** · Terna Engineering College

I chose the problem, planned the features, directed the visual design and tested the prototype. I used GitHub Copilot and ChatGPT extensively to generate and debug code and prepare the deployment.
