# Security

## Report a problem

Please don't open a public issue. Use **Security → Report a vulnerability** on this repository, with the steps to reproduce it. Only the latest version on `main` gets fixes.

## What to expect from the design

The server is meant for a home network you trust. Don't put it on the internet.

- Anyone on the same Wi-Fi can join as a player, and can also connect as the TV. There are no accounts or passwords.
- Phones join over plain HTTP. The second, HTTPS port exists because phone browsers only allow motion sensors on secure pages. Its certificate is self-signed and made on each device, so phones show a warning once.
- The server only reads files inside `public/`, and collects and sends out nothing.

Worth reporting: reading files outside `public/`, running code on the TV or a phone through a name or message, or crashing the server with a message.
