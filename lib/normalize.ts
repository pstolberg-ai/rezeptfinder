/**
 * Turn an ingredient name into a matching key:
 * "Tomatoes (canned)" -> "tomatoes", "Crème fraîche" -> "creme fraiche", "  Eggs " -> "eggs".
 */
export function normalize(name: string): string {
  return name
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
