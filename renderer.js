const { ipcRenderer } = require('electron');

const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const progressContainer = document.getElementById('progressContainer');
const progressFill = document.getElementById('progressFill');
const progressText = document.getElementById('progressText');
const stats = document.getElementById('stats');
const successMessage = document.getElementById('successMessage');
const errorMessage = document.getElementById('errorMessage');
const resetBtn = document.getElementById('resetBtn');
const outputPath = document.getElementById('outputPath');

// Drag & Drop handlers
dropZone.addEventListener('click', () => {
    fileInput.click();
});

dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('drag-over');
});

dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('drag-over');
});

dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    
    const files = e.dataTransfer.files;
    if (files.length > 0) {
        handleFile(files[0]);
    }
});

fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
        handleFile(e.target.files[0]);
    }
});

// Progress updates
ipcRenderer.on('progress', (event, data) => {
    progressFill.style.width = data.percent + '%';
    progressFill.textContent = Math.round(data.percent) + '%';
    
    const stepTexts = {
        parse: 'Parser TCX fil...',
        interpolate: 'Interpolerer data...',
        build: 'Bygger ny TCX fil...',
        save: 'Gemmer fil...',
        done: 'Færdig!'
    };
    
    progressText.textContent = stepTexts[data.step] || 'Behandler...';
});

// Reset button
resetBtn.addEventListener('click', () => {
    dropZone.style.display = 'block';
    progressContainer.style.display = 'none';
    stats.style.display = 'none';
    successMessage.style.display = 'none';
    errorMessage.style.display = 'none';
    resetBtn.style.display = 'none';
    progressFill.style.width = '0%';
    progressFill.textContent = '0%';
    fileInput.value = '';
});

async function handleFile(file) {
    if (!file.name.endsWith('.tcx')) {
        showError('Vælg venligst en .tcx fil');
        return;
    }

    // Skjul drop zone og vis progress
    dropZone.style.display = 'none';
    progressContainer.style.display = 'block';
    stats.style.display = 'none';
    successMessage.style.display = 'none';
    errorMessage.style.display = 'none';
    resetBtn.style.display = 'none';

    try {
        const result = await ipcRenderer.invoke('interpolate-tcx', file.path);
        
        if (result.success) {
            // Vis statistik
            document.getElementById('originalPoints').textContent = result.stats.original.toLocaleString('da-DK');
            document.getElementById('interpolatedPoints').textContent = result.stats.interpolated.toLocaleString('da-DK');
            document.getElementById('addedPoints').textContent = '+' + result.stats.increase.toLocaleString('da-DK');
            
            stats.style.display = 'block';
            successMessage.style.display = 'block';
            outputPath.textContent = result.outputFile;
            resetBtn.style.display = 'block';
        } else {
            showError('Fejl: ' + result.error);
        }
    } catch (error) {
        showError('Uventet fejl: ' + error.message);
    }
}

function showError(message) {
    errorMessage.textContent = '✗ ' + message;
    errorMessage.style.display = 'block';
    resetBtn.style.display = 'block';
    progressContainer.style.display = 'none';
}
