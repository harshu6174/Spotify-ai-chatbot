import os
import requests
import yt_dlp
from flask import Flask, request, jsonify, render_template, Response, stream_with_context, send_file
from flask_cors import CORS
from youtube_search import YoutubeSearch
import ollama
from dotenv import load_dotenv

load_dotenv()
app = Flask(__name__)
CORS(app)

YDL_OPTS = {
    'format': 'bestaudio/best',
    'quiet': True,
    'no_warnings': True,
    'extract_flat': False,
    'skip_download': True
}

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/search')
def search_songs():
    query = request.args.get('q')
    if not query: return jsonify([])
    try:
        results = YoutubeSearch(f"{query} audio", max_results=20).to_dict()
        songs = []
        for res in results:
            duration = res.get('duration', '0:00')
            if ":" not in duration or int(duration.split(':')[0]) < 1: continue
            songs.append({
                'id': res['id'],
                'name': res['title'],
                'primaryArtists': res['channel'],
                'image': [{}, {}, {'url': res['thumbnails'][0]}],
                'youtube_id': res['id']
            })
        return jsonify(songs)
    except Exception as e:
        return jsonify([])

@app.route('/proxy-audio')
def proxy_audio():
    y_id = request.args.get('yt_id')
    try:
        with yt_dlp.YoutubeDL(YDL_OPTS) as ydl:
            info = ydl.extract_info(f"https://www.youtube.com/watch?v={y_id}", download=False)
            url = info['url']
        resp = requests.get(url, stream=True)
        return Response(stream_with_context(resp.iter_content(chunk_size=1024*16)), content_type="audio/mpeg")
    except:
        return "Error", 500

@app.route('/api/download')
def download_song():
    y_id = request.args.get('yt_id')
    name = request.args.get('name', 'song')
    ydl_opts = {
        'format': 'bestaudio/best',
        'outtmpl': f'downloads/{name}.%(ext)s',
        'postprocessors': [{'key': 'FFmpegExtractAudio','preferredcodec': 'mp3','preferredquality': '192'}],
    }
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        ydl.download([f"https://www.youtube.com/watch?v={y_id}"])
    return jsonify({"status": "success"})

@app.route('/stream-ai', methods=['POST'])
def stream_ai():
    data = request.json
    prompt = data.get('prompt', '')
    is_rec = data.get('is_recommendation', False)
    is_autoplay = data.get('is_autoplay', False)
    
    if is_autoplay:
        system = "You are a DJ. Based on the current song, suggest exactly 5 similar song names. Format: Artist - Title. One per line. No text."
    elif is_rec:
        system = "Provide exactly 15 song recommendations: Artist - Title. New line. No numbering."
    else:
        system = "You are a helpful Spotify AI."

    def generate():
        stream = ollama.chat(model='llama3.2', messages=[{'role': 'system', 'content': system}, {'role': 'user', 'content': prompt}], stream=True)
        for chunk in stream: yield chunk['message']['content']
            
    return Response(stream_with_context(generate()), mimetype='text/plain')

if __name__ == '__main__':
    if not os.path.exists('downloads'): os.makedirs('downloads')
    app.run(port=5000, debug=True)