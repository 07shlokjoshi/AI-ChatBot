// DOM Elements
const chatContainer = document.getElementById('chat-container');
const imageContainer = document.getElementById('image-container');
const welcomeScreen = document.getElementById('chat-welcome-screen');
const imageWelcomeScreen = document.getElementById('image-welcome-screen');
const chatForm = document.getElementById('chat-form');
const userInput = document.getElementById('user-input');
const sendBtn = document.getElementById('send-btn');
const newChatBtn = document.getElementById('new-chat-btn');
const conversationList = document.getElementById('conversation-list');
const uploadImageBtn = document.getElementById('upload-image-btn');
const imageUpload = document.getElementById('image-upload');
const modeChatBtn = document.getElementById('mode-chat-btn');
const modeImageBtn = document.getElementById('mode-image-btn');
const imagePreviewContainer = document.getElementById('image-preview-container');
const imagePreviewImg = document.getElementById('image-preview-img');
const removeImageBtn = document.getElementById('remove-image-btn');

// Settings Elements
const settingsBtn = document.getElementById('settings-btn');
const settingsModal = document.getElementById('settings-modal');
const closeSettingsBtn = document.getElementById('close-settings-btn');
const hfTokenInput = document.getElementById('hf-token-input');
const saveSettingsBtn = document.getElementById('save-settings-btn');

// API Keys
function getHFToken() {
    return localStorage.getItem('hf_token') || '';
}

// State
let chatHistory = [];
let isGenerating = false;
let currentUploadedImageBase64 = null;
let currentMode = 'chat';
let activeContainer = chatContainer;

// Initialize
function init() {
    loadSessions();

    // Event Listeners
    chatForm.addEventListener('submit', (e) => {
        if (currentMode === 'chat') handleSendText(e);
        else handleGenerateImage(e);
    });
    newChatBtn.addEventListener('click', startNewChat);

    modeChatBtn.addEventListener('click', () => switchMode('chat'));
    modeImageBtn.addEventListener('click', () => switchMode('image'));

    uploadImageBtn.addEventListener('click', () => imageUpload.click());
    removeImageBtn.addEventListener('click', clearImagePreview);
    imageUpload.addEventListener('change', handleImageUpload);

    // Settings Modal
    settingsBtn.addEventListener('click', () => {
        hfTokenInput.value = getHFToken();
        settingsModal.classList.add('show');
    });
    closeSettingsBtn.addEventListener('click', () => {
        settingsModal.classList.remove('show');
    });
    saveSettingsBtn.addEventListener('click', () => {
        const token = hfTokenInput.value.trim();
        if (token) {
            localStorage.setItem('hf_token', token);
            settingsModal.classList.remove('show');
            appendMessage('ai', 'Settings saved successfully!', true);
        } else {
            alert('Please enter a valid token');
        }
    });

    // Auto-resize textarea
    userInput.addEventListener('input', function () {
        this.style.height = 'auto';
        this.style.height = (this.scrollHeight) + 'px';
        if (this.value.trim() === '') {
            this.style.height = 'auto';
        }
    });

    // Handle Enter and Shift+Enter
    userInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (this.value.trim()) {
                chatForm.dispatchEvent(new Event('submit'));
            }
        }
    });
}

function switchMode(mode) {
    if (currentMode === mode) return;
    currentMode = mode;

    if (mode === 'chat') {
        modeChatBtn.classList.add('active');
        modeImageBtn.classList.remove('active');
        userInput.placeholder = "Message Antigravity AI... (Shift+Enter for newline)";
        if (uploadImageBtn) uploadImageBtn.style.display = 'flex';
        
        chatContainer.style.display = 'flex';
        imageContainer.style.display = 'none';
        activeContainer = chatContainer;
    } else {
        modeImageBtn.classList.add('active');
        modeChatBtn.classList.remove('active');
        userInput.placeholder = "Describe the image to generate...";
        if (uploadImageBtn) uploadImageBtn.style.display = 'none';

        chatContainer.style.display = 'none';
        imageContainer.style.display = 'flex';
        activeContainer = imageContainer;
    }
    scrollToBottom();
}

function clearImagePreview() {
    currentUploadedImageBase64 = null;
    imagePreviewContainer.style.display = 'none';
    imagePreviewImg.src = '';
    imageUpload.value = '';
}

function handleImageUpload(e) {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function (event) {
        currentUploadedImageBase64 = event.target.result;
        imagePreviewImg.src = currentUploadedImageBase64;
        imagePreviewContainer.style.display = 'flex';
    };
    reader.readAsDataURL(file);
}

// Handle sending text message
async function handleSendText(e) {
    e.preventDefault();
    if (isGenerating) return;

    const token = getHFToken();
    if (!token) {
        appendMessage('ai', `<span class="error-text">Configuration Error: Please click the Settings gear icon at the top right to enter your Hugging Face API key.</span>`, true);
        return;
    }

    const text = userInput.value.trim();
    if (!text && !currentUploadedImageBase64) return;

    let messageContent = text;
    let uiDisplayContent = text ? escapeHTML(text).replace(/\\n/g, '<br />') : '';
    let targetModel = "Qwen/Qwen3-8B:nscale";

    if (currentUploadedImageBase64) {
        // Warning: Qwen model may not support vision directly, but passing it anyway as requested API
        messageContent = [
            { type: "text", text: text || "Please analyze this image." },
            { type: "image_url", image_url: { url: currentUploadedImageBase64 } }
        ];
        uiDisplayContent = `<img src="${currentUploadedImageBase64}" style="max-height: 200px; border-radius: 0.5rem; margin-bottom: 0.5rem;"><br />${uiDisplayContent}`;
    }

    // Reset input
    userInput.value = '';
    userInput.style.height = 'auto';
    clearImagePreview();

    // UI Updates
    if (welcomeScreen) welcomeScreen.style.display = 'none';

    appendMessage('user', uiDisplayContent, true);
    chatHistory.push({ role: 'user', content: messageContent });

    setLoadingState(true);

    const typingId = appendTypingIndicator();

    try {
        const responseData = await query({
            model: targetModel,
            messages: chatHistory
        });

        removeElement(typingId);

        let aiText = '';
        if (responseData.choices && responseData.choices.length > 0) {
            aiText = responseData.choices[0].message.content;
        } else {
            console.error('Unexpected response:', responseData);
            aiText = "Sorry, I received an unexpected response from the server.";
        }

        appendMessage('ai', aiText);
        chatHistory.push({ role: 'assistant', content: aiText });
        saveSession();
    } catch (error) {
        removeElement(typingId);
        appendMessage('ai', `<span class="error-text">Error: Could not connect to the API. Please check your API key and network connection.</span>`, true);
        console.error(error);
    } finally {
        setLoadingState(false);
    }
}

// Handle image generation
async function handleGenerateImage(e) {
    e.preventDefault();
    if (isGenerating) return;

    const token = getHFToken();
    if (!token) {
        appendMessage('ai', `<span class="error-text">Configuration Error: Please click the Settings gear icon at the top right to enter your Hugging Face API key.</span>`, true);
        return;
    }

    const prompt = userInput.value.trim();
    if (!prompt) {
        alert('Please enter an image description in the chat box first.');
        userInput.focus();
        return;
    }

    // Reset input
    userInput.value = '';
    userInput.style.height = 'auto';

    // UI Updates
    if (imageWelcomeScreen) imageWelcomeScreen.style.display = 'none';

    appendMessage('user', `🎨 Generate image: ${prompt}`);
    chatHistory.push({ role: 'user', content: `Generate image: ${prompt}` });

    setLoadingState(true);
    const typingId = appendTypingIndicator();

    try {
        const result = await generateImage(prompt);
        removeElement(typingId);

        // check if result is a raw Blob or a base64 string/URL
        let imageUrl;
        if (result instanceof Blob) {
            imageUrl = URL.createObjectURL(result);
        } else {
            imageUrl = result;
        }

        const imgHtml = `<img src="${imageUrl}" alt="${prompt}" loading="lazy"><p><em>Generated image for: "${prompt}"</em></p>`;
        appendMessage('ai', imgHtml, true);
        chatHistory.push({ role: 'assistant', content: `[Image Generated: ${prompt}]` });
        saveSession();
    } catch (error) {
        removeElement(typingId);
        appendMessage('ai', `<span class="error-text">Error: Failed to generate image. Please check your HuggingFace token and parameters.</span>`, true);
        console.error(error);
    } finally {
        setLoadingState(false);
    }
}

// API Functions
async function query(data) {
    const response = await fetch(
        "https://router.huggingface.co/v1/chat/completions",
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${getHFToken()}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify(data)
        }
    );

    if (!response.ok) {
        throw new Error(`API Error: ${response.status}`);
    }

    return response.json();
}

async function generateImage(prompt) {
    const response = await fetch(
        "https://router.huggingface.co/nscale/v1/images/generations",
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${getHFToken()}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                prompt: prompt,
                model: "stabilityai/stable-diffusion-xl-base-1.0",
                response_format: "b64_json"
            })
        }
    );

    if (!response.ok) {
        throw new Error(`API Error: ${response.status}`);
    }

    const contentType = response.headers.get("content-type");
    if (contentType && contentType.includes("application/json")) {
        const data = await response.json();
        if (data && data.data && data.data.length > 0) {
            if (data.data[0].b64_json) {
                return `data:image/jpeg;base64,${data.data[0].b64_json}`;
            } else if (data.data[0].url) {
                return data.data[0].url;
            }
        }
        throw new Error("Invalid response format from image generation API.");
    } else {
        return await response.blob();
    }
}

// UI Helper Functions
function appendMessage(sender, content, isHtml = false) {
    const wrapper = document.createElement('div');
    wrapper.className = `message-wrapper ${sender}`;

    const messageDiv = document.createElement('div');
    messageDiv.className = 'message';

    if (sender === 'ai') {
        const contentHtml = isHtml ? content : escapeHTML(content).replace(/\\n/g, '<br />');

        messageDiv.innerHTML = `
            <div class="ai-message-content">
                <div class="ai-icon"><i class="fa-solid fa-robot"></i></div>
                <div class="text-content">${contentHtml}</div>
            </div>
        `;
    } else {
        messageDiv.innerHTML = isHtml ? content : escapeHTML(content).replace(/\\n/g, '<br />');
    }

    wrapper.appendChild(messageDiv);
    activeContainer.appendChild(wrapper);
    scrollToBottom();
}

function appendTypingIndicator() {
    const wrapper = document.createElement('div');
    wrapper.className = `message-wrapper ai`;
    const id = 'typing-' + Date.now();
    wrapper.id = id;

    wrapper.innerHTML = `
        <div class="message">
            <div class="ai-message-content">
                <div class="ai-icon"><i class="fa-solid fa-robot"></i></div>
                <div class="typing-indicator">
                    <div class="dot"></div>
                    <div class="dot"></div>
                    <div class="dot"></div>
                </div>
            </div>
        </div>
    `;

    activeContainer.appendChild(wrapper);
    scrollToBottom();
    return id;
}

function removeElement(id) {
    const el = document.getElementById(id);
    if (el) el.remove();
}

function setLoadingState(loading) {
    isGenerating = loading;
    sendBtn.disabled = loading;
    if (uploadImageBtn) uploadImageBtn.disabled = loading;
    userInput.disabled = loading;
    if (!loading) {
        userInput.focus();
    }
}

function scrollToBottom() {
    activeContainer.scrollTop = activeContainer.scrollHeight;
}

function escapeHTML(str) {
    const p = document.createElement("p");
    p.appendChild(document.createTextNode(str));
    return p.innerHTML;
}

function startNewChat() {
    chatHistory = [];
    chatContainer.innerHTML = '';
    chatContainer.appendChild(welcomeScreen);
    welcomeScreen.style.display = 'flex';
    
    imageContainer.innerHTML = '';
    imageContainer.appendChild(imageWelcomeScreen);
    imageWelcomeScreen.style.display = 'flex';
    
    sessionStorage.removeItem('currentChat');
    updateConversationList('');
}

// Session Management (Basic)
function saveSession() {
    if (chatHistory.length === 0) return;
    sessionStorage.setItem('currentChat', JSON.stringify(chatHistory));

    const firstUserMsg = chatHistory.find(m => m.role === 'user');
    const title = firstUserMsg ? firstUserMsg.content.substring(0, 30) + '...' : 'New Conversation';
    updateConversationList(title);
}

function loadSessions() {
    const saved = sessionStorage.getItem('currentChat');
    if (saved) {
        try {
            chatHistory = JSON.parse(saved);
            if (chatHistory.length > 0) {
                welcomeScreen.style.display = 'none';

                const firstUserMsg = chatHistory.find(m => m.role === 'user');
                const title = firstUserMsg ? firstUserMsg.content.substring(0, 30) + '...' : 'New Conversation';
                updateConversationList(title);

                chatHistory.forEach(msg => {
                    if (msg.role === 'user') {
                        if (Array.isArray(msg.content)) {
                            const textPart = msg.content.find(p => p.type === 'text');
                            const imagePart = msg.content.find(p => p.type === 'image_url');
                            const text = textPart ? textPart.text : '';
                            const imageUrl = imagePart ? imagePart.image_url.url : '';
                            const uiContent = `<img src="${imageUrl}" style="max-height: 200px; border-radius: 0.5rem; margin-bottom: 0.5rem;"><br />${escapeHTML(text).replace(/\\n/g, '<br />')}`;
                            appendMessage('user', uiContent, true);
                        } else {
                            appendMessage('user', msg.content);
                        }
                    } else {
                        if (msg.content.startsWith('[Image Generated:')) {
                            const prompt = msg.content.replace('[Image Generated: ', '').replace(']', '');
                            appendMessage('ai', `<p><em>Previous image generated: "${prompt}" (Images not stored in session)</em></p>`, true);
                        } else {
                            appendMessage('ai', msg.content);
                        }
                    }
                });
            }
        } catch (e) {
            console.error("Failed to load session", e);
        }
    }
}

function updateConversationList(title) {
    if (!title) {
        conversationList.innerHTML = '';
        return;
    }
    conversationList.innerHTML = `<div class="history-item active">${escapeHTML(title)}</div>`;
}

// Start App
init();
