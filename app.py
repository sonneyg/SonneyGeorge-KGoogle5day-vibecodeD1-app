import os
import re
import hashlib
import time
import requests
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Cache for the release notes
FEED_CACHE = {
    "data": None,
    "last_fetched": 0,
    "feed_updated_at": None
}

CACHE_EXPIRY_SECONDS = 900  # 15 minutes cache

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
ATOM_NS = {'atom': 'http://www.w3.org/2005/Atom'}

def clean_text(text):
    """Strip HTML tags and clean up whitespace for Twitter sharing."""
    if not text:
        return ""
    # Strip HTML using BeautifulSoup
    soup = BeautifulSoup(text, 'html.parser')
    plain_text = soup.get_text(separator=' ')
    # Clean up multiple whitespaces and newlines
    plain_text = re.sub(r'\s+', ' ', plain_text)
    return plain_text.strip()

def parse_release_feed():
    """Fetches the XML feed, parses it, and structures the releases."""
    try:
        response = requests.get(FEED_URL, timeout=10)
        response.raise_for_status()
    except Exception as e:
        print(f"Error fetching feed: {e}")
        return None, str(e)

    try:
        # Parse XML
        root = ET.fromstring(response.content)
        
        feed_updated_elem = root.find('atom:updated', ATOM_NS)
        feed_updated_at = feed_updated_elem.text if feed_updated_elem is not None else None
        
        releases = []
        
        for entry in root.findall('atom:entry', ATOM_NS):
            # Parse core metadata
            date_str = entry.find('atom:title', ATOM_NS).text
            updated_str = entry.find('atom:updated', ATOM_NS).text
            
            link_elem = entry.find('atom:link[@rel="alternate"]', ATOM_NS)
            if link_elem is None:
                link_elem = entry.find('atom:link', ATOM_NS)
            link_url = link_elem.attrib.get('href') if link_elem is not None else ""
            
            content_elem = entry.find('atom:content', ATOM_NS)
            content_html = content_elem.text if content_elem is not None else ""
            
            # Parse the content HTML to split into individual updates
            soup = BeautifulSoup(content_html, 'html.parser')
            
            current_type = "Update"
            current_content_elements = []
            
            def append_current_item():
                if current_content_elements:
                    raw_html = "".join(str(el) for el in current_content_elements).strip()
                    cleaned_plain = clean_text(raw_html)
                    # Generate a unique hash for this specific release item
                    unique_string = f"{date_str}-{current_type}-{cleaned_plain[:100]}"
                    item_id = hashlib.md5(unique_string.encode('utf-8')).hexdigest()
                    
                    releases.append({
                        "id": item_id,
                        "date": date_str,
                        "updated": updated_str,
                        "link": link_url,
                        "type": current_type,
                        "content": raw_html,
                        "text_content": cleaned_plain
                    })
            
            # BeautifulSoup elements loop
            for child in soup.contents:
                # If child is a Tag element
                if child.name == 'h3':
                    # Save accumulated content before changing type
                    append_current_item()
                    current_type = child.get_text().strip()
                    current_content_elements = []
                elif child.name is not None:
                    current_content_elements.append(child)
            
            # Save the final item for this entry
            append_current_item()
            
        return {
            "releases": releases,
            "feed_updated_at": feed_updated_at
        }, None
        
    except Exception as e:
        print(f"Error parsing feed: {e}")
        return None, str(e)

def get_releases(force_refresh=False):
    """Retrieve releases from cache or fetch new ones if expired or forced."""
    now = time.time()
    
    if (force_refresh or 
        FEED_CACHE["data"] is None or 
        (now - FEED_CACHE["last_fetched"]) > CACHE_EXPIRY_SECONDS):
        
        print(f"Fetching fresh data from BigQuery feed (forced={force_refresh})...")
        data, error = parse_release_feed()
        if data:
            FEED_CACHE["data"] = data["releases"]
            FEED_CACHE["feed_updated_at"] = data["feed_updated_at"]
            FEED_CACHE["last_fetched"] = now
            return FEED_CACHE["data"], FEED_CACHE["feed_updated_at"], None
        else:
            # If fetch failed but we have cached data, fallback to cache
            if FEED_CACHE["data"] is not None:
                print("Fetch failed, falling back to cached data.")
                return FEED_CACHE["data"], FEED_CACHE["feed_updated_at"], f"Failed to refresh feed ({error}). Using cached data."
            return None, None, f"Failed to load feed: {error}"
            
    return FEED_CACHE["data"], FEED_CACHE["feed_updated_at"], None

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def api_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    releases, feed_updated_at, error = get_releases(force_refresh=force_refresh)
    
    if error and releases is None:
        return jsonify({
            "status": "error",
            "message": error
        }), 500
        
    return jsonify({
        "status": "success",
        "feed_updated_at": feed_updated_at,
        "fetched_at": time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(FEED_CACHE["last_fetched"])),
        "releases": releases,
        "warning": error if error else None
    })

if __name__ == '__main__':
    # Bind to 0.0.0.0 and port 5001 (or default 5000, but 5001 is safer on macOS to avoid AirPlay Receiver conflict)
    app.run(host='0.0.0.0', port=5001, debug=True)
