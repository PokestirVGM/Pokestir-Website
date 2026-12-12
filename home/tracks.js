// Pokestir — portfolio track list
// Edit this file to add or remove tracks. The player on the home page reads it automatically.
//
// Fields:
//   title    — display name shown in the player and list (required)
//   src      — path to the MP3 relative to the site root, e.g. "audio/my-track.mp3" (required)
//   duration — display string shown in the list before audio loads, e.g. "3:42" (optional)
//   wave     - optional waveform filename under home/peaks/
//   tags     — array of strings; mix freely across any categories you like
//
// Suggested tag categories (not enforced — add whatever makes sense for your work):
//   Type:     "Arrangement", "Original Composition"
//   Genre:    "Orchestral", "Jazz", "VGM", "Fusion", "Chiptune", "Piano"
//   Category: "Video Game Music", "Score", "Collab"
//   Franchise: "Pokémon", "Zelda", "Mario", "Chrono Trigger", etc.

const TRACKS = [
  {
    title: "Power Surge",
    src: "audio/Power%20Surge.mp3",
    wave: "0.svg",
    duration: "2:16",
    tags: ["Original Composition", "VGM"]
  },
  {
    title: "Unithor (Indie Cross)",
    src: "audio/Indie%20Cross%20-%20Unithor.mp3",
    wave: "1.svg",
    duration: "1:47",
    tags: ["Original Composition", "Score"]
  },
  {
    title: "Is It Worth It (Indie Cross)",
    src: "audio/Indie%20Cross%20-%20Is%20It%20Worth%20It.mp3",
    wave: "2.svg",
    duration: "2:07",
    tags: ["Original Composition", "Score"]
  },
  {
    title: "Cult of Despair (Indie Cross)",
    src: "audio/Indie%20Cross%20-%20Cult%20of%20Despair.mp3",
    wave: "3.svg",
    duration: "1:05",
    tags: ["Original Composition", "Score"]
  },
  {
    title: "The Ancestral Divide",
    src: "audio/The%20Ancestral%20Divide.mp3",
    wave: "4.svg",
    duration: "3:36",
    tags: ["Original Composition", "VGM"]
  },
  {
    title: "A Mystic Waltz",
    src: "audio/A%20Mystic%20Waltz.mp3",
    wave: "5.svg",
    duration: "2:59",
    tags: ["Original Composition", "VGM"]
  },
  {
    title: "Canubelle Park (Waga Tamashii)",
    src: "audio/Canubelle%20Park.mp3",
    wave: "6.svg",
    duration: "4:00",
    tags: ["Original Composition", "VGM"]
  },
  {
    title: "Battle Theme (Arcanimals)",
    src: "audio/Battle%20Theme%20-%20Arcanimals.mp3",
    wave: "7.svg",
    duration: "4:12",
    tags: ["Original Composition", "VGM"]
  },
  {
    title: "In the Usual Room",
    src: "audio/In%20the%20Usual%20Room.mp3",
    wave: "8.svg",
    duration: "4:55",
    tags: ["Original Composition", "VGM"]
  },
  {
    title: "Pacific Blue",
    src: "audio/Pacific%20Blue.mp3",
    wave: "9.svg",
    duration: "3:57",
    tags: ["Original Composition", "VGM"]
  },
  {
    title: "Quantum Nightscape",
    src: "audio/Quantum%20Nightscape.mp3",
    wave: "10.svg",
    duration: "2:59",
    tags: ["Original Composition", "VGM"]
  },
  {
    title: "Sapphire Reverie",
    src: "audio/Sapphire%20Reverie.mp3",
    wave: "11.svg",
    duration: "4:12",
    tags: ["Original Composition", "VGM"]
  },
  {
    title: "The Grand Archives",
    src: "audio/The%20Grand%20Archives.mp3",
    wave: "12.svg",
    duration: "3:23",
    tags: ["Original Composition", "VGM"]
  },
];
