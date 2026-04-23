"""
app.py
------
This file is the Flask web server. It handles the website interface,
receives video uploads, streams real-time logs to the frontend, 
runs the AI pipeline (main, add_missing_data, visualize), 
and serves the final processed video and data back to the user.
"""
from flask import Flask, render_template, request, jsonify, send_file, Response, stream_with_context
import subprocess
import os
import csv

app = Flask(__name__)

UPLOAD_FILENAME = 'sample.mp4'
OUTPUT_FILENAME = 'out.mp4'

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/upload', methods=['POST'])
def upload():
    if 'video' not in request.files:
        return jsonify({'error': 'No video file provided'}), 400
    
    file = request.files['video']
    if file.filename == '':
        return jsonify({'error': 'Empty file selected'}), 400

    file.save(UPLOAD_FILENAME)

    for old_file in ['test.csv', 'test_interpolated.csv', OUTPUT_FILENAME]:
        if os.path.exists(old_file):
            os.remove(old_file)

    return jsonify({'success': True})

@app.route('/process')
def process():
    def generate():
        scripts = ['main.py', 'add_missing_data.py', 'visualize.py']
        
        for script in scripts:
            yield f"data: ---> STARTING {script} <---\n\n"
            
            # Using stdbuf to disable python output buffering if possible, 
            # otherwise just run python -u for unbuffered output
            process = subprocess.Popen(
                ['python', '-u', script], 
                stdout=subprocess.PIPE, 
                stderr=subprocess.STDOUT, 
                text=True,
                bufsize=1
            )
            
            for line in iter(process.stdout.readline, ''):
                if line:
                    yield f"data: {line.strip()}\n\n"
            
            process.stdout.close()
            return_code = process.wait()
            
            if return_code != 0:
                yield f"data: ERROR: {script} failed with exit code {return_code}\n\n"
                yield "data: [ERROR]\n\n"
                return
                
            yield f"data: ---> FINISHED {script} <---\n\n"
            
        yield "data: [DONE]\n\n"

    return Response(stream_with_context(generate()), mimetype='text/event-stream')

@app.route('/data')
def get_data():
    if not os.path.exists('test.csv'):
        return jsonify({'error': 'No data found'}), 404
        
    results = []
    # Use a dictionary to keep only the best score for each car_id
    best_plates = {}
    
    try:
        with open('test.csv', 'r') as f:
            reader = csv.DictReader(f)
            for row in reader:
                car_id = row['car_id']
                try:
                    score = float(row['license_number_score'])
                    # Ignore empty/dummy values inserted by interpolator
                    if row['license_number'] == '0' or score == 0:
                        continue
                        
                    if car_id not in best_plates or score > best_plates[car_id]['score']:
                        best_plates[car_id] = {
                            'car_id': car_id,
                            'license_number': row['license_number'],
                            'score': score
                        }
                except ValueError:
                    pass
                    
        return jsonify(list(best_plates.values()))
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/video')
def get_video():
    if os.path.exists(OUTPUT_FILENAME):
        return send_file(OUTPUT_FILENAME, mimetype='video/mp4')
    return "Video not found", 404

if __name__ == '__main__':
    app.run(debug=True, port=5000, threaded=True)
