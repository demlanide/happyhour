export const TAGS: { name: string; emoji: string }[] = [
  { name: "Sushi", emoji: "🍣" },
  { name: "Desserts", emoji: "🍰" },
  { name: "Brunch", emoji: "🍳" },
  { name: "Cocktails", emoji: "🍸" },
  { name: "Oysters", emoji: "🦪" },
  { name: "Casual", emoji: "👕" },
  { name: "Upscale", emoji: "🤵" },
  { name: "Intimate", emoji: "🕯️" },
  { name: "Dive Bar", emoji: "🏮" },
  { name: "Old School", emoji: "🌍" },
  { name: "Lounge", emoji: "🛋️" },
  { name: "Bar", emoji: "🍻" },
  { name: "Sports", emoji: "📺" },
  { name: "Arcade", emoji: "🕹️" },
  { name: "Seafood", emoji: "🦐" },
  { name: "Pizza", emoji: "🍕" },
  { name: "Burgers", emoji: "🍔" },
  { name: "Tacos", emoji: "🌮" },
  { name: "Wings", emoji: "🍗" },
  { name: "Steaks", emoji: "🥩" },
  { name: "Appetizers", emoji: "🍟" },
  { name: "Salads", emoji: "🥗" },
  { name: "Breakfast", emoji: "🥞" },
  { name: "Lunch", emoji: "🥪" },
  { name: "Dinner", emoji: "🍽️" },
  { name: "Beer", emoji: "🍺" },
  { name: "Wine", emoji: "🍷" },
  { name: "Live Music", emoji: "🎸" },
  { name: "Karaoke", emoji: "🎤" },
  { name: "Trivia", emoji: "❓" },
  { name: "Dance", emoji: "💃" },
];

export const TAG_NAMES = TAGS.map((t) => t.name);

export function tagEmoji(name: string): string {
  return TAGS.find((t) => t.name === name)?.emoji ?? "🍸";
}
