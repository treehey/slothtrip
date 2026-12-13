import { compileOutline } from "@slothtrip/importer";
import { indexPlaces, locate, type Entry } from "../maps/gazetteer.js";

export const sampleReplies = {
  chengdu:
    "标题：成都慢游\n城市：成都\n第1天（老城散步）：*杜甫草堂【上午慢逛】 → 宽窄巷子 → 人民公园【找间茶馆坐坐】\n第2天（逛街与美食）：文殊院 → 春熙路 → 太古里\n备选：成都博物馆【下雨时去】",
  tokyo:
    "标题：东京周末\n城市：东京\n第1天（下町）：上野公园 → *浅草寺 → 东京晴空塔【傍晚俯瞰城市】\n第2天（城市漫步）：明治神宫 → 原宿 → 涩谷\n备选：新宿御苑"
};
export type DemoCity = keyof typeof sampleReplies;
export const notesByCity = {
  chengdu: [
    "在杜甫草堂慢慢看，去宽窄巷子走走，还想在人民公园喝茶。",
    "另一天想去文殊院，再逛春熙路和太古里。",
    "两天轻松游，喜欢文学，下雨考虑成都博物馆。"
  ],
  tokyo: [
    "上野公园、浅草寺都想逛逛，傍晚再上晴空塔。",
    "原宿的小店很多，顺路去明治神宫和涩谷。",
    "周末两天，浅草寺一定要去，新宿御苑先留作备选。"
  ]
};

// Tiny Wikidata and Atlas of China snapshot for the public demos. Check against the full index in tests.
// The demo remains interactive even if the larger download is unavailable.
const sampleEntries: Record<DemoCity, Entry[]> = {
  chengdu: [
    ["杜甫草堂", 3066217, 10402633, 4390891, 11],
    ["宽窄巷子", 3066734, 10404918, 10951691, 2],
    ["人民公园", 3065945, 10405541, 16927648, 5],
    ["文殊院", 3067790, 10407020, 0, 7],
    ["春熙路", 3065870, 10407860, 5116461, 4],
    ["成都太古里|太古里", 3065477, 10408321, 15933370, 3],
    ["成都博物馆", 3065973, 10406120, 55696247, 5]
  ],
  tokyo: [
    ["上野公园", 3571222, 13977111, 746216, 36],
    ["浅草寺", 3571456, 13979664, 615183, 31],
    ["东京晴空塔", 3571006, 13981072, 57965, 72],
    ["明治神宫", 3567611, 13969917, 287165, 33],
    ["原宿", 3567017, 13970269, 746573, 41],
    ["涩谷", 3565923, 13970396, 595153, 8],
    ["新宿御苑", 3568717, 13971064, 776863, 23]
  ]
};
export function cityDemo(city: DemoCity) {
  const result = compileOutline(sampleReplies[city], "2027-04-17");
  if (!result.ok) throw new Error(result.error);
  result.document.trip.id = "trip_demo_" + city;
  locate(result.document, indexPlaces(sampleEntries[city]), false);
  return result.document;
}
