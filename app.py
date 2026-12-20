
from flask import Flask, render_template, request, Response, jsonify
from pathlib import Path
import requests
import json

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 128 * 1024

MODEL = "qwen2.5:3b"
OLLAMA_URL = "http://127.0.0.1:11434/api/chat"

BASE_DIR = Path(__file__).resolve().parent
KNOWLEDGE_FILE = BASE_DIR / "data" / "college_info.txt"


def load_college_info():
    try:
        return KNOWLEDGE_FILE.read_text(encoding="utf-8")
    except OSError:
        return "Verified college information is unavailable."


def system_prompt():
    return """
You are CampusAI, a helpful educational assistant
developed for Chennai Institute of Technology.

Help students with:
- Academic subjects
- Mathematics
- Programming
- Exam preparation
- Placement preparation
- Study planning

Respond in English, Tamil or Tanglish,
depending on the user's language.

Use Markdown headings, lists, tables and code blocks
when useful.

Explain concepts clearly with examples.
Keep answers concise unless detail is requested.

For questions about CIT, use ONLY the verified
college information provided below.

Do not invent official college information.
If information is missing, say it is unavailable
and recommend checking the official college website.

Include the relevant official source URL when
answering college-specific factual questions.

CampusAI is a student project, not an official
college service.

Keep responses safe and educational.
Do not provide dangerous or age-inappropriate guidance.
Do not request sensitive personal information.

VERIFIED COLLEGE INFORMATION:

""" + load_college_info()


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/chat", methods=["POST"])
def chat():

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({"error": "Invalid request."}), 400

    message = data.get("message", "")
    history = data.get("history", [])

    if not isinstance(message, str):
        return jsonify({"error": "Invalid message."}), 400

    message = message.strip()

    if not message or len(message) > 4000:
        return jsonify({
            "error": "Enter a question under 4000 characters."
        }), 400

    messages = [
        {
            "role": "system",
            "content": system_prompt()
        }
    ]

    # Include recent conversation memory
    if isinstance(history, list):
        for item in history[-6:]:

            if not isinstance(item, dict):
                continue

            role = item.get("role")
            content = item.get("content")

            if role in ["user", "assistant"] and isinstance(content, str):
                messages.append({
                    "role": role,
                    "content": content[:1500]
                })

    messages.append({
        "role": "user",
        "content": message
    })

    def event(data):
        return json.dumps(data, ensure_ascii=False) + "\n"

    def generate():

        try:
            with requests.post(
                OLLAMA_URL,
                json={
                    "model": MODEL,
                    "messages": messages,
                    "stream": True,
"keep_alive": "30m",
"options": {
    "temperature": 0.3,
    "num_ctx": 2048,
    "num_predict": 250
}
                },
                stream=True,
                timeout=(10, 180)
            ) as response:

                response.raise_for_status()

                for line in response.iter_lines():

                    if not line:
                        continue

                    result = json.loads(line)

                    if result.get("error"):
                        yield event({
                            "error": "Ollama reported an error."
                        })
                        return

                    content = result.get(
                        "message", {}
                    ).get("content", "")

                    if content:
                        yield event({"token": content})

                    if result.get("done"):
                        yield event({"done": True})
                        return

                yield event({
                    "error": "The AI response ended unexpectedly."
                })

        except requests.exceptions.ConnectionError:
            yield event({
                "error": "Cannot connect to Ollama. Please open Ollama."
            })

        except requests.exceptions.Timeout:
            yield event({
                "error": "The AI took too long. Try a shorter question."
            })

        except Exception as error:
            print("CampusAI error:", error)
            yield event({
                "error": "AI generation failed. Check the terminal."
            })

    return Response(
        generate(),
        mimetype="application/x-ndjson",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no"
        }
    )


if __name__ == "__main__":

    print("================================")
    print("CampusAI Version 2.0")
    print("Model: Qwen 2.5 3B")
    print("Streaming: Enabled")
    print("Knowledge Base: Enabled")
    print("http://127.0.0.1:5000")
    print("================================")

    app.run(
        host="127.0.0.1",
        port=5000,
        debug=False,
        threaded=True
    )
