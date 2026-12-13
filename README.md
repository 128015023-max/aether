# Aether

Send files of any size from one device to another, straight from the browser. No app to install, no sign-up, and nothing is uploaded to a server.

## How it works
1. Open Aether and drop in your files.
2. Share the link (or the 6-character code, or the QR code) with the other person.
3. They open it and download directly from your device.

Files travel browser to browser over an encrypted WebRTC connection (PeerJS is only used to introduce the two browsers to each other). Because the file never sits on a server, there is no size limit and no storage to pay for.

## Good to know
- Keep the sender's tab open until the download finishes. If the sender closes it, the link stops working.
- Anyone who has the link can download, so share it only with the person you mean to.
- Most connections work out of the box. A few strict networks (some mobile data and corporate Wi-Fi) block direct connections; if a transfer will not start, put both devices on the same Wi-Fi.
- Chrome and Edge on desktop save big files straight to disk. Other browsers keep the file in memory first, so very large files may not fit on phones.

## Run it
Open index.html through any static server (for example the Live Server extension in VS Code). It needs an internet connection to load PeerJS and to introduce the two browsers.

## Tests
- node test.js checks the transfer protocol with a 3 MB file, a queued second file and an unknown request.

## Files
- index.html, style.css: the page
- app.js: the interface (send view, receive view, QR code, progress)
- aether-core.js: the transfer protocol (chunking, backpressure, ordered downloads)
- test.js: protocol tests

## Credits
Built with PeerJS and qrcode-generator.
