# Aether

Send files of any size from one device to another, straight from the browser. No app to install, no sign-up, and nothing is uploaded to a server. Styled with a fan-made One Piece, Zoro-inspired theme (green and gold, wanted-poster file cards, three-lane progress bars).

## How it works
1. Open Aether and drop in your files.
2. Share the link (or the 6-character code, or the QR code) with the other person.
3. They open it and download directly from your device.

Files travel browser to browser over an encrypted WebRTC connection (PeerJS is only used to introduce the two browsers to each other). Because the file never sits on a server, there is no size limit and no storage to pay for.

## Features
- Send several files at once, with drag and drop
- Share link, 6-character code and QR code
- Send a note or link along with the files
- Live progress with a smoothed transfer speed, steady layout on phones
- Keeps the screen awake during a transfer where the browser allows it
- Artwork: bg.jpg (neon page background) and zoro-hero.jpg (home banner) sit in the repo root. Replace them with your own pictures using the same file names.

## Speed
- File data is sent as raw binary chunks (up to 255 KB, sized from what the connection allows) instead of PeerJS's default packing
- The next 4 MB block is read from disk while the current one is being sent
- Sending pauses only when the connection buffer is full, so the link stays busy
- The page redraws at most 5 times a second, so the interface never slows the transfer
- Your real speed is still limited by both internet connections

## Good to know
- Keep the sender's tab open until the download finishes. If the sender closes it, the link stops working.
- Anyone who has the link can download, so share it only with the person you mean to.
- Most connections work out of the box. A few strict networks block direct connections; if a transfer will not start, put both devices on the same Wi-Fi.
- Chrome and Edge on desktop save big files straight to disk. Other browsers (including phones) keep the file in memory first, so very large files may not fit.

## Run it
Open index.html through any static server (for example the Live Server extension in VS Code). It needs an internet connection to load PeerJS and to introduce the two browsers.

## Tests
node test.js checks the transfer protocol with a 3 MB file, a queued second file, notes and an unknown request.

## Files
- index.html, style.css: the page and theme
- app.js: the interface (send view, receive view, QR code, progress, notes)
- aether-core.js: the transfer protocol (chunking, backpressure, ordered downloads)
- test.js: protocol tests
- bg.jpg, zoro-hero.jpg: artwork

## Credits
Built with PeerJS and qrcode-generator. One Piece belongs to Eiichiro Oda, Shueisha and Toei Animation; this is an unofficial fan theme. The artwork is fan art and is not owned by this project.
