from flask import Flask, render_template

app = Flask(__name__)
app.url_map.strict_slashes = False


@app.get("/")
def home():
    return render_template("home.html", page_title="Home", page_id="home")


@app.get("/breathe")
def breathe_reset():
    return render_template("breathe.html", page_title="Breathe & Reset", page_id="breathe")


@app.get("/journal")
def journal():
    return render_template("journal.html", page_title="My Journal", page_id="journal")


@app.get("/games")
def mini_games():
    return render_template("mini_games.html", page_title="Mini Games", page_id="mini-games")


@app.get("/focus")
def focus_room():
    return render_template("focus.html", page_title="Focus Room", page_id="focus")


@app.get("/breathe/room")
def breathing_room():
    return render_template("breathing_room.html", page_title="Breathing Room", page_id="breathing-room")


@app.get("/games/memory-match")
def memory_match():
    return render_template("memory_match.html", page_title="Memory Match", page_id="memory-match")


@app.get("/games/sudoku")
def sudoku():
    return render_template("sudoku.html", page_title="Sudoku", page_id="sudoku")


if __name__ == "__main__":
    app.run()
