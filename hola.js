const overlay = document.getElementById('image-overlay');
const nextBtn = document.getElementById('next-image');

const keywords = ['minimal', 'technology', 'interior', 'architecture', 'workspace', 'abstract', 'dark'];

function getRandomImage() {
    const keyword = keywords[Math.floor(Math.random() * keywords.length)];
    const randomId = Math.floor(Math.random() * 1000);
    return `https://images.unsplash.com/photo-${randomId}?auto=format&fit=crop&q=80&w=1920&keyword=${keyword}`;
    // Since direct random ID might fail, Unsplash Source is better if still available, 
    // but the official way is a specific URL or the random endpoint.
    // Let's use the more reliable random endpoint:
}

function setRandomBackground() {
    const keyword = keywords[Math.floor(Math.random() * keywords.length)];
    const url = `https://source.unsplash.com/featured/1920x1080?${keyword},dark&sig=${Math.random()}`;

    // Smooth transition
    const img = new Image();
    img.src = url;
    img.onload = () => {
        overlay.style.backgroundImage = `url('${url}')`;
    };
}

// Initial set
setRandomBackground();

// Event listener
nextBtn.addEventListener('click', () => {
    setRandomBackground();
});

// Subtle zoom animation pulse
let zoom = 1.1;
let direction = 1;
setInterval(() => {
    zoom += 0.0001 * direction;
    if (zoom > 1.2 || zoom < 1.05) direction *= -1;
    overlay.style.transform = `scale(${zoom})`;
}, 10);
