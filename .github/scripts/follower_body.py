# Builds the site call for the weekly follower log from x.json (FxTwitter's answer). Used by follower-counts.yml.
import json, sys
week = sys.argv[1]
counts = {}
try:
    u = json.load(open('x.json')).get('user') or {}
    if isinstance(u.get('followers'), int):
        counts['x'] = {'followers': u['followers'], 'following': u.get('following'), 'posts': u.get('tweets'),
                       'source': 'FxTwitter (public, via GitHub)'}
except Exception as e:
    print('X read failed:', e, file=sys.stderr)
print(json.dumps({'calls': [{'route': 'manage/followers', 'method': 'POST',
                             'body': {'week': week, 'fetchBluesky': True, 'fetchYouTube': True, 'counts': counts}}]}))
