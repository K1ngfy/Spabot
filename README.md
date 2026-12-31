# Spabot 🤖

**Spabot** is an intelligent Chrome Extension designed to boost your productivity when working with **Splunk SPL** and **ELK Kibana ES|QL**. It provides a handy floating assistant directly inside Splunk Search and Kibana Discover with quick access to saved searches, syntax references, indexes/data views, macros, and REST API endpoints.

![Spabot Icon](icons/icon.svg)

## ✨ Features

*   **🚀 Smart Saved Searches**: Store frequently used SPL and ES|QL snippets organized into groups (folders), with inline search & filtering.
*   **📂 Quick References**: Built-in and customizable cheat sheets for:
    *   **Splunk**: Indexes, Macros, and REST API endpoints.
    *   **Kibana (ELK)**: ES|QL syntax references and Data Views (supports classic and Monaco ES|QL editors).
*   **➕ Inline Management**: Add new saved searches, indexes, macros, REST endpoints, ES|QL snippets, or data views directly from the menu.
*   **🎨 Customizable Skins & Bubbles**: Choose from 14 bot skins (including shape skins like UFO, Cat, Astro, Panda, Frog, Slime, etc.) and 8 speech bubble styles with live preview.
*   **🧘 Quiet Mode (Zen Mode)**: Disable greetings, random quote bubbles, and idle animations whenever you want a distraction-free workspace.
*   **🔀 Per-Platform Toggle**: Independently enable or disable Spabot on Splunk or Kibana without reloading.
*   **💾 Import / Export**: Backup your configuration to JSON or share it with teammates via the Options page.
*   **🔄 Check for Updates**: Check for the latest GitHub release directly from the Options page.
*   **🆔 UUID Generator**: Quickly insert a random UUID (`{{UUID}}`) into your search bar.

## 📦 Installation

1.  Download the latest release `.zip` from [GitHub Releases](https://github.com/K1ngfy/Spabot/releases) (or clone this repository).
2.  Open Google Chrome and navigate to `chrome://extensions/`.
3.  Enable **Developer mode** in the top-right corner.
4.  Click **Load unpacked** and select the extracted folder.
5.  Spabot should now appear in your browser!

## 🛠 Usage

1.  **Open Spabot**: Navigate to a Splunk Search page (`.../app/<app>/search`) or Kibana Discover (`.../app/discover`). You will see the Spabot icon inside the search bar.
2.  **Menu**: Click the bot icon to open the main menu.
3.  **Insert Code**: Click any Saved Search or Reference item to insert it into the search bar.
4.  **Add New Items**: Use the **+** buttons in the menu to add new saved searches or references inline.
5.  **Search**: Click the **🔍** icon in the Saved Search header to filter your templates.

## ⚙️ Configuration

Right-click the extension icon and select **Options**, or click **Settings** inside the Spabot menu to:
*   Enable/disable Spabot per platform (Splunk / Kibana).
*   Manage (Edit/Delete/Search/Filter) all your saved searches and references.
*   Customize Bot Skin and Bubble Style with live preview.
*   Toggle **Quiet Mode (Zen Mode)** to suppress bubbles and animations.
*   **Import/Export** your data for backup or sharing.
*   **Check for Updates** and visit the [GitHub Repository](https://github.com/K1ngfy/Spabot).

## 📝 License

[MIT](LICENSE)
