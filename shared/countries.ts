/** Approximate country centroids for placing a named location on the globe when
 * Geo's place record carries no coordinates. Names are matched case-insensitively
 * against the country name and its aliases, as a whole string or a trailing word. */
export interface CountryPoint {
  name: string;
  lat: number;
  lng: number;
  aliases?: string[];
}
export const COUNTRIES: CountryPoint[] = [
  { name: "Afghanistan", lat: 33.9, lng: 67.7 },
  { name: "Albania", lat: 41.2, lng: 20.2 },
  { name: "Algeria", lat: 28.0, lng: 1.7 },
  { name: "Argentina", lat: -38.4, lng: -63.6 },
  { name: "Armenia", lat: 40.1, lng: 45.0 },
  { name: "Australia", lat: -25.3, lng: 133.8 },
  { name: "Austria", lat: 47.5, lng: 14.6 },
  { name: "Azerbaijan", lat: 40.1, lng: 47.6 },
  { name: "Bahrain", lat: 26.0, lng: 50.6 },
  { name: "Bangladesh", lat: 23.7, lng: 90.4 },
  { name: "Belarus", lat: 53.7, lng: 27.9 },
  { name: "Belgium", lat: 50.5, lng: 4.5 },
  { name: "Benin", lat: 9.3, lng: 2.3 },
  { name: "Bolivia", lat: -16.3, lng: -63.6 },
  { name: "Bosnia and Herzegovina", lat: 43.9, lng: 17.7, aliases: ["Bosnia"] },
  { name: "Botswana", lat: -22.3, lng: 24.7 },
  { name: "Brazil", lat: -14.2, lng: -51.9, aliases: ["Brasil"] },
  { name: "Bulgaria", lat: 42.7, lng: 25.5 },
  { name: "Burkina Faso", lat: 12.2, lng: -1.6 },
  { name: "Cambodia", lat: 12.6, lng: 105.0 },
  { name: "Cameroon", lat: 7.4, lng: 12.4 },
  { name: "Canada", lat: 56.1, lng: -106.3 },
  { name: "Chile", lat: -35.7, lng: -71.5 },
  { name: "China", lat: 35.9, lng: 104.2, aliases: ["PRC"] },
  { name: "Colombia", lat: 4.6, lng: -74.3 },
  { name: "Costa Rica", lat: 9.7, lng: -83.8 },
  { name: "Croatia", lat: 45.1, lng: 15.2 },
  { name: "Cuba", lat: 21.5, lng: -77.8 },
  { name: "Cyprus", lat: 35.1, lng: 33.4 },
  { name: "Czech Republic", lat: 49.8, lng: 15.5, aliases: ["Czechia"] },
  { name: "Denmark", lat: 56.3, lng: 9.5 },
  { name: "Dominican Republic", lat: 18.7, lng: -70.2 },
  { name: "Ecuador", lat: -1.8, lng: -78.2 },
  { name: "Egypt", lat: 26.8, lng: 30.8 },
  { name: "El Salvador", lat: 13.8, lng: -88.9 },
  { name: "Estonia", lat: 58.6, lng: 25.0 },
  { name: "Ethiopia", lat: 9.1, lng: 40.5 },
  { name: "Finland", lat: 61.9, lng: 25.7 },
  { name: "France", lat: 46.2, lng: 2.2 },
  { name: "Georgia", lat: 42.3, lng: 43.4 },
  { name: "Germany", lat: 51.2, lng: 10.5, aliases: ["Deutschland"] },
  { name: "Ghana", lat: 7.9, lng: -1.0 },
  { name: "Greece", lat: 39.1, lng: 21.8 },
  { name: "Guatemala", lat: 15.8, lng: -90.2 },
  { name: "Honduras", lat: 15.2, lng: -86.2 },
  { name: "Hong Kong", lat: 22.3, lng: 114.2 },
  { name: "Hungary", lat: 47.2, lng: 19.5 },
  { name: "Iceland", lat: 64.9, lng: -19.0 },
  { name: "India", lat: 20.6, lng: 79.0, aliases: ["Bharat"] },
  { name: "Indonesia", lat: -0.8, lng: 113.9 },
  { name: "Iran", lat: 32.4, lng: 53.7 },
  { name: "Iraq", lat: 33.2, lng: 43.7 },
  { name: "Ireland", lat: 53.4, lng: -8.2 },
  { name: "Israel", lat: 31.0, lng: 34.9 },
  { name: "Italy", lat: 41.9, lng: 12.6, aliases: ["Italia"] },
  { name: "Ivory Coast", lat: 7.5, lng: -5.5, aliases: ["Côte d'Ivoire", "Cote d'Ivoire"] },
  { name: "Jamaica", lat: 18.1, lng: -77.3 },
  { name: "Japan", lat: 36.2, lng: 138.3 },
  { name: "Jordan", lat: 30.6, lng: 36.2 },
  { name: "Kazakhstan", lat: 48.0, lng: 66.9 },
  { name: "Kenya", lat: -0.0, lng: 37.9 },
  { name: "Kuwait", lat: 29.3, lng: 47.5 },
  { name: "Kyrgyzstan", lat: 41.2, lng: 74.8 },
  { name: "Latvia", lat: 56.9, lng: 24.6 },
  { name: "Lebanon", lat: 33.9, lng: 35.9 },
  { name: "Lithuania", lat: 55.2, lng: 23.9 },
  { name: "Luxembourg", lat: 49.8, lng: 6.1 },
  { name: "Malaysia", lat: 4.2, lng: 101.9 },
  { name: "Malta", lat: 35.9, lng: 14.4 },
  { name: "Mexico", lat: 23.6, lng: -102.6, aliases: ["México"] },
  { name: "Moldova", lat: 47.4, lng: 28.4 },
  { name: "Mongolia", lat: 46.9, lng: 103.8 },
  { name: "Morocco", lat: 31.8, lng: -7.1 },
  { name: "Mozambique", lat: -18.7, lng: 35.5 },
  { name: "Myanmar", lat: 19.8, lng: 96.7, aliases: ["Burma"] },
  { name: "Namibia", lat: -22.9, lng: 18.5 },
  { name: "Nepal", lat: 28.4, lng: 84.1 },
  { name: "Netherlands", lat: 52.1, lng: 5.3, aliases: ["Holland", "The Netherlands"] },
  { name: "New Zealand", lat: -40.9, lng: 174.9, aliases: ["Aotearoa"] },
  { name: "Nicaragua", lat: 12.9, lng: -85.2 },
  { name: "Nigeria", lat: 9.1, lng: 8.7 },
  { name: "North Macedonia", lat: 41.6, lng: 21.7, aliases: ["Macedonia"] },
  { name: "Norway", lat: 60.5, lng: 8.5 },
  { name: "Oman", lat: 21.5, lng: 55.9 },
  { name: "Pakistan", lat: 30.4, lng: 69.3 },
  { name: "Panama", lat: 8.5, lng: -80.8 },
  { name: "Paraguay", lat: -23.4, lng: -58.4 },
  { name: "Peru", lat: -9.2, lng: -75.0 },
  { name: "Philippines", lat: 12.9, lng: 121.8 },
  { name: "Poland", lat: 51.9, lng: 19.1, aliases: ["Polska"] },
  { name: "Portugal", lat: 39.4, lng: -8.2 },
  { name: "Qatar", lat: 25.4, lng: 51.2 },
  { name: "Romania", lat: 45.9, lng: 25.0 },
  { name: "Russia", lat: 61.5, lng: 105.3, aliases: ["Russian Federation"] },
  { name: "Rwanda", lat: -1.9, lng: 29.9 },
  { name: "Saudi Arabia", lat: 23.9, lng: 45.1, aliases: ["KSA"] },
  { name: "Senegal", lat: 14.5, lng: -14.5 },
  { name: "Serbia", lat: 44.0, lng: 21.0 },
  { name: "Singapore", lat: 1.35, lng: 103.8 },
  { name: "Slovakia", lat: 48.7, lng: 19.7 },
  { name: "Slovenia", lat: 46.2, lng: 15.0 },
  { name: "South Africa", lat: -30.6, lng: 22.9 },
  { name: "South Korea", lat: 35.9, lng: 127.8, aliases: ["Korea", "Republic of Korea"] },
  { name: "Spain", lat: 40.5, lng: -3.7, aliases: ["España"] },
  { name: "Sri Lanka", lat: 7.9, lng: 80.8 },
  { name: "Sweden", lat: 60.1, lng: 18.6 },
  { name: "Switzerland", lat: 46.8, lng: 8.2 },
  { name: "Taiwan", lat: 23.7, lng: 121.0 },
  { name: "Tanzania", lat: -6.4, lng: 34.9 },
  { name: "Thailand", lat: 15.9, lng: 100.9 },
  { name: "Tunisia", lat: 33.9, lng: 9.5 },
  { name: "Turkey", lat: 38.96, lng: 35.2, aliases: ["Türkiye", "Turkiye"] },
  { name: "Uganda", lat: 1.4, lng: 32.3 },
  { name: "Ukraine", lat: 48.4, lng: 31.2 },
  { name: "United Arab Emirates", lat: 23.4, lng: 53.8, aliases: ["UAE", "Emirates", "Dubai", "Abu Dhabi"] },
  { name: "United Kingdom", lat: 55.4, lng: -3.4, aliases: ["UK", "Great Britain", "Britain", "England", "Scotland", "Wales", "London"] },
  { name: "United States", lat: 37.1, lng: -95.7, aliases: ["USA", "US", "U.S.", "U.S.A.", "United States of America", "America"] },
  { name: "Uruguay", lat: -32.5, lng: -55.8 },
  { name: "Uzbekistan", lat: 41.4, lng: 64.6 },
  { name: "Venezuela", lat: 6.4, lng: -66.6 },
  { name: "Vietnam", lat: 14.1, lng: 108.3, aliases: ["Viet Nam"] },
  { name: "Zambia", lat: -13.1, lng: 27.8 },
  { name: "Zimbabwe", lat: -19.0, lng: 29.2 },
];
const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .trim()
    .replace(/\s+/g, " ");
const index = new Map<string, CountryPoint>();
for (const c of COUNTRIES)
  for (const key of [c.name, ...(c.aliases ?? [])]) index.set(normalize(key), c);
/** Whole-name match first, then the last one or two words ("accra ghana", "Lisbon, Portugal"). */
export function countryPoint(name: string): CountryPoint | null {
  const text = normalize(name);
  if (!text) return null;
  if (index.has(text)) return index.get(text)!;
  const words = text.split(" ");
  for (const n of [2, 1]) {
    const tail = words.slice(-n).join(" ");
    if (index.has(tail)) return index.get(tail)!;
  }
  return null;
}
