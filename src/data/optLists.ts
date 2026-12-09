// Listas reutilizáveis de opções (<select>) das 18 lições do curso.
export type SelectOption = { value: string; label: string };

export const OPT_LISTS: Record<string, SelectOption[]> = {
  "pronouns": [
    {
      "value": "I",
      "label": "I"
    },
    {
      "value": "You",
      "label": "You"
    },
    {
      "value": "He",
      "label": "He"
    },
    {
      "value": "She",
      "label": "She"
    },
    {
      "value": "It",
      "label": "It"
    },
    {
      "value": "We",
      "label": "We"
    },
    {
      "value": "They",
      "label": "They"
    }
  ],
  "days": [
    {
      "value": "Monday",
      "label": "Monday"
    },
    {
      "value": "Tuesday",
      "label": "Tuesday"
    },
    {
      "value": "Wednesday",
      "label": "Wednesday"
    },
    {
      "value": "Thursday",
      "label": "Thursday"
    },
    {
      "value": "Friday",
      "label": "Friday"
    },
    {
      "value": "Saturday",
      "label": "Saturday"
    },
    {
      "value": "Sunday",
      "label": "Sunday"
    }
  ],
  "vowels-1a": [
    {
      "value": "i1",
      "label": "/ɪ/ (in)"
    },
    {
      "value": "i2",
      "label": "/i/ (me)"
    },
    {
      "value": "ae",
      "label": "/æ/ (cat)"
    },
    {
      "value": "e",
      "label": "/ɛ/ (bed)"
    },
    {
      "value": "ei",
      "label": "/eɪ/ (cake)"
    },
    {
      "value": "ai",
      "label": "/aɪ/ (like)"
    }
  ],
  "countries-1b": [
    {
      "value": "Japan",
      "label": "Japan"
    },
    {
      "value": "Japanese",
      "label": "Japanese"
    },
    {
      "value": "Canada",
      "label": "Canada"
    },
    {
      "value": "Canadian",
      "label": "Canadian"
    },
    {
      "value": "Peru",
      "label": "Peru"
    },
    {
      "value": "Peruvian",
      "label": "Peruvian"
    },
    {
      "value": "Brazil",
      "label": "Brazil"
    },
    {
      "value": "Brazilian",
      "label": "Brazilian"
    }
  ],
  "cardinals": [
    {
      "value": "north",
      "label": "north"
    },
    {
      "value": "east",
      "label": "east"
    },
    {
      "value": "south",
      "label": "south"
    },
    {
      "value": "west",
      "label": "west"
    }
  ],
  "continents": [
    {
      "value": "Africa",
      "label": "Africa"
    },
    {
      "value": "Asia",
      "label": "Asia"
    },
    {
      "value": "Australia",
      "label": "Australia"
    },
    {
      "value": "Europe",
      "label": "Europe"
    },
    {
      "value": "North America",
      "label": "North America"
    },
    {
      "value": "South America",
      "label": "South America"
    }
  ],
  "short-answers": [
    {
      "value": "Yes, I am.",
      "label": "Yes, I am."
    },
    {
      "value": "No, I'm not.",
      "label": "No, I'm not."
    },
    {
      "value": "Yes, he is.",
      "label": "Yes, he is."
    },
    {
      "value": "No, he isn't.",
      "label": "No, he isn't."
    },
    {
      "value": "Yes, she is.",
      "label": "Yes, she is."
    },
    {
      "value": "No, she isn't.",
      "label": "No, she isn't."
    },
    {
      "value": "Yes, it is.",
      "label": "Yes, it is."
    },
    {
      "value": "No, it isn't.",
      "label": "No, it isn't."
    },
    {
      "value": "Yes, they are.",
      "label": "Yes, they are."
    },
    {
      "value": "No, they aren't.",
      "label": "No, they aren't."
    }
  ],
  "sounds-1b": [
    {
      "value": "ch",
      "label": "/tʃ/ (chair)"
    },
    {
      "value": "sh",
      "label": "/ʃ/ (ship)"
    },
    {
      "value": "j",
      "label": "/dʒ/ (jam)"
    }
  ],
  "possessives": [
    {
      "value": "my",
      "label": "my"
    },
    {
      "value": "your",
      "label": "your"
    },
    {
      "value": "his",
      "label": "his"
    },
    {
      "value": "her",
      "label": "her"
    },
    {
      "value": "its",
      "label": "its"
    },
    {
      "value": "our",
      "label": "our"
    },
    {
      "value": "their",
      "label": "their"
    }
  ],
  "classroom-objects": [
    {
      "value": "board",
      "label": "board"
    },
    {
      "value": "chair",
      "label": "chair"
    },
    {
      "value": "computer",
      "label": "computer"
    },
    {
      "value": "desk",
      "label": "desk"
    },
    {
      "value": "door",
      "label": "door"
    },
    {
      "value": "picture",
      "label": "picture"
    },
    {
      "value": "table",
      "label": "table"
    },
    {
      "value": "wall",
      "label": "wall"
    },
    {
      "value": "window",
      "label": "window"
    }
  ],
  "teacher-phrases": [
    {
      "value": "Open your books, please.",
      "label": "Open your books, please."
    },
    {
      "value": "Go to page 14.",
      "label": "Go to page 14."
    },
    {
      "value": "Look at the board.",
      "label": "Look at the board."
    },
    {
      "value": "Work in pairs.",
      "label": "Work in pairs."
    },
    {
      "value": "Turn off your cell phone.",
      "label": "Turn off your cell phone."
    },
    {
      "value": "Stand up, please.",
      "label": "Stand up, please."
    }
  ],
  "student-phrases": [
    {
      "value": "Sorry I'm late.",
      "label": "Sorry I'm late."
    },
    {
      "value": "Can you repeat that, please?",
      "label": "Can you repeat that, please?"
    },
    {
      "value": "How do you spell it?",
      "label": "How do you spell it?"
    },
    {
      "value": "What page is it?",
      "label": "What page is it?"
    },
    {
      "value": "I don't understand.",
      "label": "I don't understand."
    },
    {
      "value": "What's \"armário\" in English?",
      "label": "What's \"armário\" in English?"
    }
  ],
  "its-choice": [
    {
      "value": "its",
      "label": "its"
    },
    {
      "value": "it's",
      "label": "it's"
    }
  ],
  "alpha-sounds": [
    {
      "value": "ei",
      "label": "/eɪ/ (A, train)"
    },
    {
      "value": "i",
      "label": "/i/ (B, tree)"
    },
    {
      "value": "e",
      "label": "/ɛ/ (F, egg)"
    },
    {
      "value": "ai",
      "label": "/aɪ/ (I, bike)"
    },
    {
      "value": "ou",
      "label": "/oʊ/ (O, phone)"
    },
    {
      "value": "u",
      "label": "/u/ (Q, boot)"
    },
    {
      "value": "ar",
      "label": "/ɑr/ (R, car)"
    }
  ],
  "articles-2a": [
    {
      "value": "a",
      "label": "a"
    },
    {
      "value": "an",
      "label": "an"
    }
  ],
  "demonstratives-2a": [
    {
      "value": "this",
      "label": "this"
    },
    {
      "value": "that",
      "label": "that"
    },
    {
      "value": "these",
      "label": "these"
    },
    {
      "value": "those",
      "label": "those"
    }
  ],
  "objects-2a": [
    {
      "value": "calendar",
      "label": "calendar"
    },
    {
      "value": "cell phone",
      "label": "cell phone"
    },
    {
      "value": "change purse",
      "label": "change purse"
    },
    {
      "value": "credit card",
      "label": "credit card"
    },
    {
      "value": "dictionary",
      "label": "dictionary"
    },
    {
      "value": "glasses",
      "label": "glasses"
    },
    {
      "value": "headphones",
      "label": "headphones"
    },
    {
      "value": "ID card",
      "label": "ID card"
    },
    {
      "value": "key",
      "label": "key"
    },
    {
      "value": "lamp",
      "label": "lamp"
    },
    {
      "value": "laptop",
      "label": "laptop"
    },
    {
      "value": "magazine",
      "label": "magazine"
    },
    {
      "value": "newspaper",
      "label": "newspaper"
    },
    {
      "value": "pen",
      "label": "pen"
    },
    {
      "value": "pencil",
      "label": "pencil"
    },
    {
      "value": "photo",
      "label": "photo"
    },
    {
      "value": "printer",
      "label": "printer"
    },
    {
      "value": "receipt",
      "label": "receipt"
    },
    {
      "value": "scissors",
      "label": "scissors"
    },
    {
      "value": "stamp",
      "label": "stamp"
    },
    {
      "value": "sunglasses",
      "label": "sunglasses"
    },
    {
      "value": "ticket",
      "label": "ticket"
    },
    {
      "value": "tissue",
      "label": "tissue"
    },
    {
      "value": "umbrella",
      "label": "umbrella"
    },
    {
      "value": "wallet",
      "label": "wallet"
    },
    {
      "value": "watch",
      "label": "watch"
    }
  ],
  "plurals-sound-2a": [
    {
      "value": "no",
      "label": "Sem sílaba extra (/s/ ou /z/)"
    },
    {
      "value": "iz",
      "label": "Com sílaba extra (/ɪz/)"
    }
  ],
  "th-sounds-2a": [
    {
      "value": "voiced",
      "label": "/ð/ (mother — this, that)"
    },
    {
      "value": "voiceless",
      "label": "/θ/ (thumb — three, thanks)"
    }
  ],
  "colors-2b": [
    {
      "value": "black",
      "label": "black"
    },
    {
      "value": "blue",
      "label": "blue"
    },
    {
      "value": "brown",
      "label": "brown"
    },
    {
      "value": "gray",
      "label": "gray"
    },
    {
      "value": "green",
      "label": "green"
    },
    {
      "value": "orange",
      "label": "orange"
    },
    {
      "value": "pink",
      "label": "pink"
    },
    {
      "value": "red",
      "label": "red"
    },
    {
      "value": "white",
      "label": "white"
    },
    {
      "value": "yellow",
      "label": "yellow"
    }
  ],
  "adj-opposites-2b": [
    {
      "value": "bad",
      "label": "bad"
    },
    {
      "value": "big",
      "label": "big"
    },
    {
      "value": "cheap",
      "label": "cheap"
    },
    {
      "value": "clean",
      "label": "clean"
    },
    {
      "value": "cold",
      "label": "cold"
    },
    {
      "value": "dangerous",
      "label": "dangerous"
    },
    {
      "value": "difficult",
      "label": "difficult"
    },
    {
      "value": "dirty",
      "label": "dirty"
    },
    {
      "value": "easy",
      "label": "easy"
    },
    {
      "value": "empty",
      "label": "empty"
    },
    {
      "value": "expensive",
      "label": "expensive"
    },
    {
      "value": "far",
      "label": "far"
    },
    {
      "value": "fast",
      "label": "fast"
    },
    {
      "value": "full",
      "label": "full"
    },
    {
      "value": "good",
      "label": "good"
    },
    {
      "value": "high",
      "label": "high"
    },
    {
      "value": "hot",
      "label": "hot"
    },
    {
      "value": "long",
      "label": "long"
    },
    {
      "value": "low",
      "label": "low"
    },
    {
      "value": "near",
      "label": "near"
    },
    {
      "value": "new",
      "label": "new"
    },
    {
      "value": "old",
      "label": "old"
    },
    {
      "value": "poor",
      "label": "poor"
    },
    {
      "value": "rich",
      "label": "rich"
    },
    {
      "value": "right",
      "label": "right"
    },
    {
      "value": "safe",
      "label": "safe"
    },
    {
      "value": "short",
      "label": "short"
    },
    {
      "value": "slow",
      "label": "slow"
    },
    {
      "value": "small",
      "label": "small"
    },
    {
      "value": "strong",
      "label": "strong"
    },
    {
      "value": "weak",
      "label": "weak"
    },
    {
      "value": "wrong",
      "label": "wrong"
    }
  ],
  "vowels-2b": [
    {
      "value": "i1",
      "label": "/ɪ/ (big, rich)"
    },
    {
      "value": "i2",
      "label": "/i/ (cheap, jeans)"
    },
    {
      "value": "a",
      "label": "/ɑ/ (hot, watch)"
    },
    {
      "value": "o",
      "label": "/ɔ/ (long, small)"
    },
    {
      "value": "u1",
      "label": "/ʊ/ (good, book)"
    },
    {
      "value": "u2",
      "label": "/u/ (blue, shoes)"
    }
  ],
  "feelings-2c": [
    {
      "value": "angry",
      "label": "angry"
    },
    {
      "value": "bored",
      "label": "bored"
    },
    {
      "value": "cold",
      "label": "cold"
    },
    {
      "value": "happy",
      "label": "happy"
    },
    {
      "value": "hot",
      "label": "hot"
    },
    {
      "value": "hungry",
      "label": "hungry"
    },
    {
      "value": "sad",
      "label": "sad"
    },
    {
      "value": "stressed",
      "label": "stressed"
    },
    {
      "value": "thirsty",
      "label": "thirsty"
    },
    {
      "value": "tired",
      "label": "tired"
    },
    {
      "value": "worried",
      "label": "worried"
    }
  ],
  "signs-2c": [
    {
      "value": "Be careful.",
      "label": "Be careful."
    },
    {
      "value": "Be quiet.",
      "label": "Be quiet."
    },
    {
      "value": "Cross the road now.",
      "label": "Cross the road now."
    },
    {
      "value": "Don't eat or drink here.",
      "label": "Don't eat or drink here."
    },
    {
      "value": "Don't park here.",
      "label": "Don't park here."
    },
    {
      "value": "Don't smoke here.",
      "label": "Don't smoke here."
    },
    {
      "value": "Don't take photos.",
      "label": "Don't take photos."
    },
    {
      "value": "Don't turn right.",
      "label": "Don't turn right."
    },
    {
      "value": "Slow down.",
      "label": "Slow down."
    },
    {
      "value": "Stop here.",
      "label": "Stop here."
    },
    {
      "value": "Turn left.",
      "label": "Turn left."
    },
    {
      "value": "Turn off your cell phone.",
      "label": "Turn off your cell phone."
    }
  ],
  "places-2c": [
    {
      "value": "in the van",
      "label": "in the van"
    },
    {
      "value": "at the café",
      "label": "at the café"
    },
    {
      "value": "at the hotel",
      "label": "at the hotel"
    },
    {
      "value": "at the park",
      "label": "at the park"
    }
  ],
  "vowels-2c": [
    {
      "value": "ae",
      "label": "/æ/ (cat — angry, happy)"
    },
    {
      "value": "uh",
      "label": "/ʌ/ (up — hungry, Monday)"
    }
  ],
  "verbs-3a": [
    {
      "value": "cook",
      "label": "cook"
    },
    {
      "value": "do",
      "label": "do"
    },
    {
      "value": "drink",
      "label": "drink"
    },
    {
      "value": "eat",
      "label": "eat"
    },
    {
      "value": "go",
      "label": "go"
    },
    {
      "value": "have",
      "label": "have"
    },
    {
      "value": "like",
      "label": "like"
    },
    {
      "value": "listen",
      "label": "listen"
    },
    {
      "value": "live",
      "label": "live"
    },
    {
      "value": "play",
      "label": "play"
    },
    {
      "value": "read",
      "label": "read"
    },
    {
      "value": "say",
      "label": "say"
    },
    {
      "value": "speak",
      "label": "speak"
    },
    {
      "value": "study",
      "label": "study"
    },
    {
      "value": "take",
      "label": "take"
    },
    {
      "value": "want",
      "label": "want"
    },
    {
      "value": "watch",
      "label": "watch"
    },
    {
      "value": "wear",
      "label": "wear"
    },
    {
      "value": "work",
      "label": "work"
    }
  ],
  "aux-3a": [
    {
      "value": "do",
      "label": "do"
    },
    {
      "value": "don't",
      "label": "don't"
    },
    {
      "value": "does",
      "label": "does"
    },
    {
      "value": "doesn't",
      "label": "doesn't"
    }
  ],
  "s-sound-3a": [
    {
      "value": "s",
      "label": "/s/ (works, likes)"
    },
    {
      "value": "z",
      "label": "/z/ (lives, plays)"
    },
    {
      "value": "iz",
      "label": "/ɪz/ (watches, finishes)"
    }
  ],
  "same-diff-3a": [
    {
      "value": "S",
      "label": "S (mesmo som vocálico)"
    },
    {
      "value": "D",
      "label": "D (som diferente)"
    }
  ],
  "jobs-3b": [
    {
      "value": "accountant",
      "label": "accountant"
    },
    {
      "value": "actor",
      "label": "actor"
    },
    {
      "value": "administrative assistant",
      "label": "administrative assistant"
    },
    {
      "value": "architect",
      "label": "architect"
    },
    {
      "value": "chef",
      "label": "chef"
    },
    {
      "value": "construction worker",
      "label": "construction worker"
    },
    {
      "value": "dentist",
      "label": "dentist"
    },
    {
      "value": "doctor",
      "label": "doctor"
    },
    {
      "value": "engineer",
      "label": "engineer"
    },
    {
      "value": "factory worker",
      "label": "factory worker"
    },
    {
      "value": "flight attendant",
      "label": "flight attendant"
    },
    {
      "value": "hair stylist",
      "label": "hair stylist"
    },
    {
      "value": "journalist",
      "label": "journalist"
    },
    {
      "value": "lawyer",
      "label": "lawyer"
    },
    {
      "value": "manager",
      "label": "manager"
    },
    {
      "value": "model",
      "label": "model"
    },
    {
      "value": "musician",
      "label": "musician"
    },
    {
      "value": "nurse",
      "label": "nurse"
    },
    {
      "value": "pharmacist",
      "label": "pharmacist"
    },
    {
      "value": "pilot",
      "label": "pilot"
    },
    {
      "value": "police officer",
      "label": "police officer"
    },
    {
      "value": "receptionist",
      "label": "receptionist"
    },
    {
      "value": "salesperson",
      "label": "salesperson"
    },
    {
      "value": "soccer player",
      "label": "soccer player"
    },
    {
      "value": "soldier",
      "label": "soldier"
    },
    {
      "value": "taxi driver",
      "label": "taxi driver"
    },
    {
      "value": "teacher",
      "label": "teacher"
    },
    {
      "value": "veterinarian",
      "label": "veterinarian"
    },
    {
      "value": "waiter",
      "label": "waiter"
    }
  ],
  "work-prep-3b": [
    {
      "value": "a",
      "label": "a"
    },
    {
      "value": "an",
      "label": "an"
    },
    {
      "value": "for",
      "label": "for"
    },
    {
      "value": "in",
      "label": "in"
    },
    {
      "value": "at",
      "label": "at"
    }
  ],
  "aux-be-3b": [
    {
      "value": "do",
      "label": "do"
    },
    {
      "value": "does",
      "label": "does"
    },
    {
      "value": "is",
      "label": "is"
    },
    {
      "value": "are",
      "label": "are"
    }
  ],
  "er-or-3b": [
    {
      "value": "-er",
      "label": "-er"
    },
    {
      "value": "-or",
      "label": "-or"
    }
  ],
  "qwords-3c": [
    {
      "value": "What",
      "label": "What"
    },
    {
      "value": "What kind of",
      "label": "What kind of"
    },
    {
      "value": "Which",
      "label": "Which"
    },
    {
      "value": "Who",
      "label": "Who"
    },
    {
      "value": "Where",
      "label": "Where"
    },
    {
      "value": "When",
      "label": "When"
    },
    {
      "value": "Why",
      "label": "Why"
    },
    {
      "value": "How",
      "label": "How"
    },
    {
      "value": "How old",
      "label": "How old"
    },
    {
      "value": "How many",
      "label": "How many"
    },
    {
      "value": "How much",
      "label": "How much"
    }
  ],
  "connectors-3c": [
    {
      "value": "and",
      "label": "and"
    },
    {
      "value": "but",
      "label": "but"
    },
    {
      "value": "or",
      "label": "or"
    }
  ],
  "interest-3c": [
    {
      "value": "Me too.",
      "label": "Me too."
    },
    {
      "value": "Really?",
      "label": "Really?"
    },
    {
      "value": "How interesting!",
      "label": "How interesting!"
    },
    {
      "value": "What about you?",
      "label": "What about you?"
    },
    {
      "value": "That's not my thing.",
      "label": "That's not my thing."
    }
  ],
  "cafe-3c": [
    {
      "value": "Can I help you?",
      "label": "Can I help you?"
    },
    {
      "value": "What would you like?",
      "label": "What would you like?"
    },
    {
      "value": "Can I have a latte, please?",
      "label": "Can I have a latte, please?"
    },
    {
      "value": "Regular or large?",
      "label": "Regular or large?"
    },
    {
      "value": "To have here or to go?",
      "label": "To have here or to go?"
    },
    {
      "value": "How much is that?",
      "label": "How much is that?"
    }
  ],
  "qsound-3c": [
    {
      "value": "my",
      "label": "my (/aɪ/)"
    },
    {
      "value": "rich",
      "label": "rich (/ɪ/)"
    },
    {
      "value": "you",
      "label": "you (/u/)"
    },
    {
      "value": "but",
      "label": "but (/ʌ/)"
    },
    {
      "value": "now",
      "label": "now (/aʊ/)"
    },
    {
      "value": "ten",
      "label": "ten (/ɛ/)"
    },
    {
      "value": "there",
      "label": "there (/ɛr/)"
    }
  ],
  "family-4a": [
    {
      "value": "aunt",
      "label": "aunt"
    },
    {
      "value": "brother",
      "label": "brother"
    },
    {
      "value": "brother-in-law",
      "label": "brother-in-law"
    },
    {
      "value": "cousin",
      "label": "cousin"
    },
    {
      "value": "daughter",
      "label": "daughter"
    },
    {
      "value": "father",
      "label": "father"
    },
    {
      "value": "grandfather",
      "label": "grandfather"
    },
    {
      "value": "grandmother",
      "label": "grandmother"
    },
    {
      "value": "grandparents",
      "label": "grandparents"
    },
    {
      "value": "husband",
      "label": "husband"
    },
    {
      "value": "mother",
      "label": "mother"
    },
    {
      "value": "nephew",
      "label": "nephew"
    },
    {
      "value": "niece",
      "label": "niece"
    },
    {
      "value": "parents",
      "label": "parents"
    },
    {
      "value": "sister",
      "label": "sister"
    },
    {
      "value": "sister-in-law",
      "label": "sister-in-law"
    },
    {
      "value": "son",
      "label": "son"
    },
    {
      "value": "uncle",
      "label": "uncle"
    },
    {
      "value": "wife",
      "label": "wife"
    }
  ],
  "whose-whos-4a": [
    {
      "value": "Whose",
      "label": "Whose"
    },
    {
      "value": "Who's",
      "label": "Who's"
    }
  ],
  "s-type-4a": [
    {
      "value": "poss",
      "label": "Possessivo ('s)"
    },
    {
      "value": "is",
      "label": "Verbo is (contração)"
    }
  ],
  "o-sounds-4a": [
    {
      "value": "up",
      "label": "/ʌ/ (up — son, come)"
    },
    {
      "value": "phone",
      "label": "/oʊ/ (phone — home, go)"
    },
    {
      "value": "clock",
      "label": "/ɑ/ (clock — job, hot)"
    },
    {
      "value": "boot",
      "label": "/u/ (boot — do, who)"
    }
  ],
  "poss-s-4a": [
    {
      "value": "s",
      "label": "/s/ (Mark's, Kate's)"
    },
    {
      "value": "z",
      "label": "/z/ (Dora's, Andy's)"
    },
    {
      "value": "iz",
      "label": "/ɪz/ (Grace's, Charles's)"
    }
  ],
  "prep-time-4b": [
    {
      "value": "in",
      "label": "in"
    },
    {
      "value": "on",
      "label": "on"
    },
    {
      "value": "at",
      "label": "at"
    }
  ],
  "prep-place-4b": [
    {
      "value": "at",
      "label": "at"
    },
    {
      "value": "in",
      "label": "in"
    },
    {
      "value": "to",
      "label": "to"
    },
    {
      "value": "none",
      "label": "— (sem preposição)"
    }
  ],
  "routine-verbs-4b": [
    {
      "value": "have",
      "label": "have"
    },
    {
      "value": "go",
      "label": "go"
    },
    {
      "value": "get",
      "label": "get"
    },
    {
      "value": "take",
      "label": "take"
    },
    {
      "value": "do",
      "label": "do"
    }
  ],
  "connectors-4b": [
    {
      "value": "then",
      "label": "then"
    },
    {
      "value": "after",
      "label": "after"
    },
    {
      "value": "before",
      "label": "before"
    },
    {
      "value": "during",
      "label": "during"
    },
    {
      "value": "from",
      "label": "from"
    },
    {
      "value": "to",
      "label": "to"
    }
  ],
  "freq-adv-4c": [
    {
      "value": "always",
      "label": "always"
    },
    {
      "value": "usually",
      "label": "usually"
    },
    {
      "value": "often",
      "label": "often"
    },
    {
      "value": "sometimes",
      "label": "sometimes"
    },
    {
      "value": "hardly ever",
      "label": "hardly ever"
    },
    {
      "value": "never",
      "label": "never"
    }
  ],
  "freq-expr-4c": [
    {
      "value": "every",
      "label": "every"
    },
    {
      "value": "once",
      "label": "once"
    },
    {
      "value": "twice",
      "label": "twice"
    },
    {
      "value": "three times",
      "label": "three times"
    }
  ],
  "h-sound-4c": [
    {
      "value": "h",
      "label": "/h/ (pronunciado)"
    },
    {
      "value": "silent",
      "label": "mudo (não pronuncia)"
    }
  ],
  "h-words-4c": [
    {
      "value": "half",
      "label": "half"
    },
    {
      "value": "happy",
      "label": "happy"
    },
    {
      "value": "hardly",
      "label": "hardly"
    },
    {
      "value": "here",
      "label": "here"
    },
    {
      "value": "high",
      "label": "high"
    },
    {
      "value": "hour",
      "label": "hour"
    },
    {
      "value": "how",
      "label": "how"
    },
    {
      "value": "hurry",
      "label": "hurry"
    }
  ],
  "can-use-5a": [
    {
      "value": "ability",
      "label": "Habilidade"
    },
    {
      "value": "possibility",
      "label": "Possibilidade"
    },
    {
      "value": "permission",
      "label": "Permissão / Proibição"
    },
    {
      "value": "request",
      "label": "Pedido"
    }
  ],
  "verbs-5a": [
    {
      "value": "buy",
      "label": "buy"
    },
    {
      "value": "find",
      "label": "find"
    },
    {
      "value": "hear",
      "label": "hear"
    },
    {
      "value": "help",
      "label": "help"
    },
    {
      "value": "look for",
      "label": "look for"
    },
    {
      "value": "play",
      "label": "play"
    },
    {
      "value": "run",
      "label": "run"
    },
    {
      "value": "talk",
      "label": "talk"
    }
  ],
  "can-cant-5a": [
    {
      "value": "can",
      "label": "can"
    },
    {
      "value": "can't",
      "label": "can't"
    }
  ],
  "vowels-5a": [
    {
      "value": "ae",
      "label": "/æ/ (cat — bad, have)"
    },
    {
      "value": "ar",
      "label": "/ɑr/ (car — park, card)"
    }
  ],
  "noise-5b": [
    {
      "value": "barking dog",
      "label": "barking dog"
    },
    {
      "value": "loud TV",
      "label": "loud TV"
    },
    {
      "value": "loud music / instruments",
      "label": "loud music / instruments"
    },
    {
      "value": "crying baby",
      "label": "crying baby"
    }
  ],
  "weather-5c": [
    {
      "value": "sunny",
      "label": "sunny"
    },
    {
      "value": "hot",
      "label": "hot"
    },
    {
      "value": "cloudy",
      "label": "cloudy"
    },
    {
      "value": "windy",
      "label": "windy"
    },
    {
      "value": "foggy",
      "label": "foggy"
    },
    {
      "value": "cold",
      "label": "cold"
    },
    {
      "value": "raining",
      "label": "raining"
    },
    {
      "value": "snowing",
      "label": "snowing"
    }
  ],
  "seasons-5c": [
    {
      "value": "spring",
      "label": "spring"
    },
    {
      "value": "summer",
      "label": "summer"
    },
    {
      "value": "fall",
      "label": "fall"
    },
    {
      "value": "winter",
      "label": "winter"
    }
  ],
  "clothes-5c": [
    {
      "value": "a jacket",
      "label": "a jacket"
    },
    {
      "value": "a shirt",
      "label": "a shirt"
    },
    {
      "value": "a T-shirt",
      "label": "a T-shirt"
    },
    {
      "value": "a skirt",
      "label": "a skirt"
    },
    {
      "value": "a sweater",
      "label": "a sweater"
    },
    {
      "value": "jeans",
      "label": "jeans"
    },
    {
      "value": "shoes",
      "label": "shoes"
    },
    {
      "value": "pants",
      "label": "pants"
    }
  ],
  "store-5c": [
    {
      "value": "Can I help you?",
      "label": "Can I help you?"
    },
    {
      "value": "What size is this shirt?",
      "label": "What size is this shirt?"
    },
    {
      "value": "Where can I try it on?",
      "label": "Where can I try it on?"
    },
    {
      "value": "The changing rooms are over there.",
      "label": "The changing rooms are over there."
    },
    {
      "value": "How much is it?",
      "label": "How much is it?"
    }
  ],
  "obj-pronouns-6a": [
    {
      "value": "me",
      "label": "me"
    },
    {
      "value": "you",
      "label": "you"
    },
    {
      "value": "him",
      "label": "him"
    },
    {
      "value": "her",
      "label": "her"
    },
    {
      "value": "it",
      "label": "it"
    },
    {
      "value": "us",
      "label": "us"
    },
    {
      "value": "them",
      "label": "them"
    }
  ],
  "phone-6a": [
    {
      "value": "answer",
      "label": "answer"
    },
    {
      "value": "It's",
      "label": "It's"
    },
    {
      "value": "message",
      "label": "message"
    },
    {
      "value": "Press",
      "label": "Press"
    },
    {
      "value": "there",
      "label": "there"
    },
    {
      "value": "this",
      "label": "this"
    },
    {
      "value": "wrong",
      "label": "wrong"
    }
  ],
  "vowels-6a": [
    {
      "value": "ai",
      "label": "/aɪ/ (bike — I, my)"
    },
    {
      "value": "i",
      "label": "/i/ (tree — he, me)"
    },
    {
      "value": "i1",
      "label": "/ɪ/ (fish — him, it)"
    }
  ],
  "months-6b": [
    {
      "value": "January",
      "label": "January"
    },
    {
      "value": "February",
      "label": "February"
    },
    {
      "value": "March",
      "label": "March"
    },
    {
      "value": "April",
      "label": "April"
    },
    {
      "value": "May",
      "label": "May"
    },
    {
      "value": "June",
      "label": "June"
    },
    {
      "value": "July",
      "label": "July"
    },
    {
      "value": "August",
      "label": "August"
    },
    {
      "value": "September",
      "label": "September"
    },
    {
      "value": "October",
      "label": "October"
    },
    {
      "value": "November",
      "label": "November"
    },
    {
      "value": "December",
      "label": "December"
    }
  ],
  "ordinals-6b": [
    {
      "value": "first",
      "label": "first"
    },
    {
      "value": "second",
      "label": "second"
    },
    {
      "value": "third",
      "label": "third"
    },
    {
      "value": "fourth",
      "label": "fourth"
    },
    {
      "value": "fifth",
      "label": "fifth"
    },
    {
      "value": "sixth",
      "label": "sixth"
    },
    {
      "value": "eighth",
      "label": "eighth"
    },
    {
      "value": "ninth",
      "label": "ninth"
    },
    {
      "value": "twelfth",
      "label": "twelfth"
    },
    {
      "value": "twentieth",
      "label": "twentieth"
    },
    {
      "value": "twenty-first",
      "label": "twenty-first"
    },
    {
      "value": "thirty-first",
      "label": "thirty-first"
    }
  ],
  "in-on-6b": [
    {
      "value": "in",
      "label": "in"
    },
    {
      "value": "on",
      "label": "on"
    }
  ],
  "like-scale-6b": [
    {
      "value": "love",
      "label": "love"
    },
    {
      "value": "like",
      "label": "like"
    },
    {
      "value": "don't mind",
      "label": "don't mind"
    },
    {
      "value": "don't like",
      "label": "don't like"
    },
    {
      "value": "hate",
      "label": "hate"
    }
  ],
  "be-do-6c": [
    {
      "value": "am",
      "label": "am"
    },
    {
      "value": "is",
      "label": "is"
    },
    {
      "value": "are",
      "label": "are"
    },
    {
      "value": "isn't",
      "label": "isn't"
    },
    {
      "value": "aren't",
      "label": "aren't"
    },
    {
      "value": "do",
      "label": "do"
    },
    {
      "value": "does",
      "label": "does"
    },
    {
      "value": "don't",
      "label": "don't"
    },
    {
      "value": "doesn't",
      "label": "doesn't"
    }
  ],
  "music-6c": [
    {
      "value": "concert",
      "label": "concert"
    },
    {
      "value": "download",
      "label": "download"
    },
    {
      "value": "fan club",
      "label": "fan club"
    },
    {
      "value": "go dancing",
      "label": "go dancing"
    },
    {
      "value": "karaoke",
      "label": "karaoke"
    },
    {
      "value": "lyrics",
      "label": "lyrics"
    },
    {
      "value": "orchestra",
      "label": "orchestra"
    }
  ]
};
