import { characters } from "../data/content";
import { bookJourney as readingOrder, course as order } from "./catalog";

export { chapters, familiar, stations, trailProgress } from "./catalog";
export const byId = new Map(characters.map((item) => [item.id, item]));
export const bookJourney = readingOrder.map((item) => byId.get(item.id)!);
export const course = order.map((item) => byId.get(item.id)!);
