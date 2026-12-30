# Archivist

Keeps every chat in reach: a bar above the chat, a window with all chats from all cards, and a reader for old chats. Made for SillyTavern 1.20. It was called Top Chat Bar before 2.0; settings carry over.

It replaces the Chat Top Bar extension and Yggdrasil's world band, and can't run beside them (they use the same element names). If one is on, Archivist waits and offers to turn it off in Extensions → Archivist.

## The bar
- **Chat name:** click it for this card's chats, in groups. **All chats** in there opens the chats window.
- **Buttons:** new, close and full chat list. Rename and delete are in the ⋯ menu. Each can be on the bar, in the menu or hidden.
- **Search:** finds the phrase in the whole chat. Enter goes to the newest match, then back through earlier ones; Shift+Enter goes forward.
- **World:** Living World's mood and off-screen events. Click for the details. Time, place, weather and the scene are Scribe's and start switched off.
- **Width:** a strip across the whole screen with its contents over the chat, or only as wide as the chat.

It only shows while a chat is open.

## The chats window
- **This card:** the open card's chats with groups, pins and branches.
- **All chats:** every chat of every card and group, newest first or by card. By card, each card shows its own groups. Clicking a chat opens its card and then the chat.
- Typing finds cards and chats by name. Enter searches inside every message, which reads every chat file and can take a while.
- The newest 100 load first, and more as you scroll. ⟳ reads everything again.
- Rename and delete are only under This card.

## Reading old chats
The book button on any chat opens it in the reader. The chat you're in stays open, and the old one isn't changed. The reader has its own search, remembers where you stopped, and can sit in a window or on the right side.

## Docker
Docker 1.4.1 docks both windows, as **Chats** and **Old chat reader**. Docked, they also work on the library page.

## Groups
Groups, pins and branch nesting are Too Many Chats' own data (`extension_settings.chat_folders`), so both show the same groups. It works without Too Many Chats too.
Branches are recognised by name ("… - Branch #2"), so a renamed branch stands on its own.

## For other extensions
- `Archivist.chats.open('all' | 'card')`, `Archivist.chats.close()`: the window (`#arv-chats`).
- `Archivist.reader.open({ key, name, avatar, group }, 'chat name')`, `Archivist.reader.close()`: the reader (`#arv-reader`). `Archivist.read('chat name')` reads one of the open card's.
- Element names kept from the old bar: `#extensionTopBar`, `#extensionTopBarChatName` (a button, not a select), `#extensionTopBarSearchInput` and the button ids.

## Files
`index.js` bar, search, settings · `list.js` a card's chat list · `allchats.js` all cards · `window.js` the chats window · `reader.js` reader · `world.js` world part · `chats.js` chat files · `store.js` settings and groups · `menu.js` menus · `marks.js` search marks
