
const chatBox = document.getElementById("chat-box");
const userInput = document.getElementById("user-input");
const chatForm = document.getElementById("chat-form");
const sendButton = document.getElementById("send-button");
const stopButton = document.getElementById("stop-button");
const statusLabel = document.getElementById("status");

let history = [];
let controller = null;
let generating = false;

const initialChat = chatBox.innerHTML;

function scrollBottom() {
    chatBox.scrollTop = chatBox.scrollHeight;
}

function renderMarkdown(element, text) {

    if (window.marked && window.DOMPurify) {

        element.innerHTML = DOMPurify.sanitize(
            marked.parse(text),
            {
                USE_PROFILES: { html: true },
                FORBID_TAGS: ["img", "iframe", "form", "style"]
            }
        );

    } else {

        element.textContent = text;
        element.style.whiteSpace = "pre-wrap";
    }

    scrollBottom();
}

function addUserMessage(text) {

    const message = document.createElement("div");

    message.className = "message user";
    message.textContent = text;

    chatBox.appendChild(message);

    scrollBottom();
}

function createBotMessage() {

    const wrapper = document.createElement("div");
    wrapper.className = "message bot";

    const answer = document.createElement("div");
    answer.className = "answer";
    answer.textContent = "CampusAI is thinking...";

    wrapper.appendChild(answer);
    chatBox.appendChild(wrapper);

    scrollBottom();

    return { wrapper, answer };
}

function addCopyButton(wrapper, text) {

    const button = document.createElement("button");

    button.className = "copy-button";
    button.textContent = "📋 Copy response";

    button.onclick = async function () {

        try {

            await navigator.clipboard.writeText(text);
            button.textContent = "✓ Copied";

            setTimeout(() => {
                button.textContent = "📋 Copy response";
            }, 1500);

        } catch {

            button.textContent = "Copy unavailable";
        }
    };

    wrapper.appendChild(button);
}

function setGenerating(value) {

    generating = value;

    sendButton.disabled = value;
    stopButton.hidden = !value;

    statusLabel.textContent = value
        ? "● Generating..."
        : "● Ready";
}

async function sendMessage() {

    const message = userInput.value.trim();

    if (!message || generating) return;

    addUserMessage(message);

    userInput.value = "";

    const { wrapper, answer } = createBotMessage();

    let fullReply = "";
    let completed = false;

    controller = new AbortController();

    setGenerating(true);

    try {

        const response = await fetch("/chat", {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                message: message,
                history: history.slice(-6)
            }),

            signal: controller.signal
        });

        if (!response.ok || !response.body) {
            throw new Error("Server connection failed.");
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();

        let buffer = "";

        function processLine(line) {

            if (!line.trim()) return;

            const event = JSON.parse(line);

            if (event.error) {
                throw new Error(event.error);
            }

            if (event.token) {

                fullReply += event.token;

                renderMarkdown(answer, fullReply);
            }

            if (event.done) {
                completed = true;
            }
        }

        while (true) {

            const { done, value } = await reader.read();

            if (done) break;

            buffer += decoder.decode(
                value,
                { stream: true }
            );

            const lines = buffer.split("\n");

            buffer = lines.pop();

            for (const line of lines) {
                processLine(line);
            }
        }

        buffer += decoder.decode();

        if (buffer.trim()) {
            processLine(buffer);
        }

        if (!completed || !fullReply.trim()) {
            throw new Error("Incomplete AI response.");
        }

        history.push({
            role: "user",
            content: message
        });

        history.push({
            role: "assistant",
            content: fullReply
        });

        history = history.slice(-12);

        addCopyButton(wrapper, fullReply);

    } catch (error) {

        if (error.name === "AbortError") {

            answer.textContent =
                fullReply + "\n\n[Generation stopped]";

        } else {

            answer.textContent =
                fullReply + "\n\n" + error.message;
        }

    } finally {

        controller = null;

        setGenerating(false);

        scrollBottom();

        userInput.focus();
    }
}

function quickAsk(question) {

    if (generating) return;

    userInput.value = question;

    sendMessage();
}

chatForm.addEventListener("submit", function (event) {

    event.preventDefault();

    sendMessage();
});

stopButton.addEventListener("click", function () {

    if (controller) {
        controller.abort();
    }
});

document.getElementById("new-chat")
    .addEventListener("click", function () {

        if (generating) {

            alert("Stop the current response first.");

            return;
        }

        history = [];

        chatBox.innerHTML = initialChat;

        userInput.focus();
    });

document.getElementById("theme-button")
    .addEventListener("click", function () {

        document.body.classList.toggle("dark");

        localStorage.setItem(
            "campusai-theme",
            document.body.classList.contains("dark")
                ? "dark"
                : "light"
        );
    });

if (localStorage.getItem("campusai-theme") === "dark") {

    document.body.classList.add("dark");
}

