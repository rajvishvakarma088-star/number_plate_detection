document.addEventListener('DOMContentLoaded', () => {
    const dropZone = document.getElementById('drop-zone');
    const fileInput = document.getElementById('video-input');
    const submitBtn = document.getElementById('submit-btn');
    const form = document.getElementById('upload-form');
    
    const uploadCard = document.getElementById('upload-card');
    const loadingState = document.getElementById('loading-state');
    const resultState = document.getElementById('result-state');
    
    const terminalOutput = document.getElementById('terminal-output');
    const outputVideo = document.getElementById('output-video');
    const dataTableBody = document.getElementById('data-table-body');
    const resetBtn = document.getElementById('reset-btn');

    let eventSource = null;

    // Handle drag and drop events
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
        dropZone.addEventListener(eventName, preventDefaults, false);
    });

    function preventDefaults(e) {
        e.preventDefault();
        e.stopPropagation();
    }

    ['dragenter', 'dragover'].forEach(eventName => {
        dropZone.addEventListener(eventName, () => dropZone.classList.add('dragover'), false);
    });

    ['dragleave', 'drop'].forEach(eventName => {
        dropZone.addEventListener(eventName, () => dropZone.classList.remove('dragover'), false);
    });

    dropZone.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        const files = dt.files;
        handleFiles(files);
    });

    fileInput.addEventListener('change', function() {
        handleFiles(this.files);
    });

    function handleFiles(files) {
        if (files.length > 0) {
            const file = files[0];
            if (file.type.startsWith('video/')) {
                fileInput.files = files; // Update input
                dropZone.querySelector('h2').textContent = file.name;
                dropZone.querySelector('p').textContent = 'Ready to process';
                submitBtn.disabled = false;
            } else {
                alert('Please upload a valid video file.');
                submitBtn.disabled = true;
            }
        }
    }

    function appendToTerminal(text) {
        const p = document.createElement('p');
        p.textContent = text;
        terminalOutput.appendChild(p);
        terminalOutput.scrollTop = terminalOutput.scrollHeight;
    }

    // Form Submission
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        if (!fileInput.files.length) return;

        const formData = new FormData(form);

        // UI Transition to Loading
        uploadCard.classList.add('hidden');
        loadingState.classList.remove('hidden');
        terminalOutput.innerHTML = ''; // clear terminal

        try {
            // First upload the file
            const uploadResponse = await fetch('/upload', {
                method: 'POST',
                body: formData
            });

            const uploadData = await uploadResponse.json();

            if (!uploadData.success) {
                alert(`Upload Error: ${uploadData.error}`);
                resetUI();
                return;
            }

            // Begin SSE connection to process and stream logs
            appendToTerminal("Initializing AI deep learning pipeline...");
            eventSource = new EventSource('/process');
            
            eventSource.onmessage = function(event) {
                if (event.data === "[DONE]") {
                    eventSource.close();
                    finalizeProcessing();
                } else if (event.data === "[ERROR]") {
                    eventSource.close();
                    appendToTerminal("Pipeline failed during execution. Check logs above.");
                    alert("Processing failed. Check terminal logs.");
                } else {
                    appendToTerminal(event.data);
                }
            };
            
            eventSource.onerror = function() {
                eventSource.close();
                appendToTerminal("Lost connection to server log stream.");
            };

        } catch (err) {
            console.error(err);
            alert('An unexpected error occurred during processing.');
            resetUI();
        }
    });

    async function finalizeProcessing() {
        // Load the video
        outputVideo.querySelector('source').src = `/video?t=${new Date().getTime()}`;
        outputVideo.load();
        
        // Fetch and load the table data
        try {
            const dataResponse = await fetch('/data');
            const data = await dataResponse.json();
            
            dataTableBody.innerHTML = '';
            
            if (data.error) {
                dataTableBody.innerHTML = `<tr><td colspan="3">${data.error}</td></tr>`;
            } else if (data.length === 0) {
                dataTableBody.innerHTML = `<tr><td colspan="3" style="text-align:center">No license plates detected</td></tr>`;
            } else {
                data.forEach(item => {
                    const row = document.createElement('tr');
                    
                    const scorePercentage = (item.score * 100).toFixed(1) + '%';
                    
                    row.innerHTML = `
                        <td>#${item.car_id}</td>
                        <td style="font-family: 'Fira Code', monospace; letter-spacing: 1px;">${item.license_number}</td>
                        <td><span class="score-badge">${scorePercentage}</span></td>
                    `;
                    dataTableBody.appendChild(row);
                });
            }
        } catch (e) {
            console.error("Error fetching data:", e);
        }

        // Show result state
        loadingState.classList.add('hidden');
        resultState.classList.remove('hidden');
    }

    // Reset UI
    resetBtn.addEventListener('click', resetUI);

    function resetUI() {
        if (eventSource) {
            eventSource.close();
        }
        form.reset();
        dropZone.querySelector('h2').textContent = 'Drop your traffic video here';
        dropZone.querySelector('p').textContent = 'or click to browse from your computer';
        submitBtn.disabled = true;
        
        resultState.classList.add('hidden');
        loadingState.classList.add('hidden');
        uploadCard.classList.remove('hidden');
    }
});
