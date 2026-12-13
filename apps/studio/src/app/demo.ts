import {
  TRIPSPEC_SCHEMA_VERSION,
  type TripSpecDocument,
  type Place,
  type ItineraryItem
} from "@slothtrip/schema";

// Hand-authored example. Article coordinates are reference points, never route geometry.
// Source links travel with the JSON. The browser only opens them on an explicit click.
const landmarks = [
  ["bridge", "断桥", 30.26083, 120.14694],
  ["moon", "平湖秋月", 30.25436, 120.14151],
  ["seal", "西泠印社", 30.25306, 120.13528],
  ["lotus", "曲院风荷", 30.25349, 120.13073],
  ["fish", "花港观鱼", 30.23436, 120.13729],
  ["temple", "净慈寺", 30.23116, 120.14455],
  ["pagoda", "雷峰塔", 30.23389, 120.145],
  ["willows", "柳浪闻莺", 30.24591, 120.15299],
  ["museum", "浙江省博物馆", 30.25333, 120.13889],
  ["silk", "中国丝绸博物馆", 30.225, 120.14722]
] as const;
type Landmark = (typeof landmarks)[number][0];
const places: Place[] = landmarks.map(([id, name, latitude, longitude]) => ({
  id: "place_" + id,
  name,
  city: "杭州",
  category: "attraction",
  geo: { latitude, longitude, crs: "WGS84", source: "imported" },
  sources: [
    {
      id: "source_" + id,
      platform: "website",
      title: "位置参考 · " + name,
      url: "https://zh.wikipedia.org/wiki/" + encodeURIComponent(name)
    }
  ]
}));
function visit(
  id: Landmark,
  period: "early_morning" | "morning" | "afternoon" | "evening",
  notes: string,
  must = false
): ItineraryItem {
  const place = places.find((p) => p.id === "place_" + id)!;
  return {
    id: "item_" + id,
    place_id: place.id,
    title: place.name,
    type: "attraction",
    priority: must ? "must" : "want",
    time: { precision: "period", period },
    notes
  };
}

export const collectedNotes = [
  "清早从断桥上白堤，走到平湖秋月。喜欢印章，西泠印社一定要去。傍晚再到曲院风荷坐坐。",
  "另一天想沿南岸慢慢走。花港观鱼、净慈寺、雷峰塔都想去，最后留点时间去柳浪闻莺吹风。",
  "如果下雨，就从浙江省博物馆的孤山馆区和中国丝绸博物馆里挑一个。两个人出发，不排满每一分钟。"
];

export const demoTrip: TripSpecDocument = {
  schema_version: TRIPSPEC_SCHEMA_VERSION,
  trip: {
    id: "trip_west_lake",
    title: "杭州 · 西湖慢游",
    start_date: "2027-04-17",
    end_date: "2027-04-18",
    traveler_count: 2,
    pace: "relaxed",
    default_currency: "CNY",
    summary: "沿湖走两天。第一天逛白堤和孤山，第二天留给南岸的园林和晚风。"
  },
  places,
  days: [
    {
      id: "day_north",
      date: "2027-04-17",
      title: "从断桥走到曲院风荷",
      items: [
        visit("bridge", "early_morning", "趁清早人少，从这里上白堤。"),
        visit("moon", "morning", "在湖边坐一会儿，给拍照留点时间。"),
        visit("seal", "afternoon", "喜欢篆刻，想慢慢看石刻和印章。", true),
        visit("lotus", "evening", "找个临水的位置等晚霞。")
      ]
    },
    {
      id: "day_south",
      date: "2027-04-18",
      title: "南岸的园林与晚风",
      items: [
        visit("fish", "morning", "从园林和鱼池开始今天的散步。"),
        visit("temple", "afternoon", "留一段安静的午后。"),
        visit("pagoda", "afternoon", "留足登塔和远眺湖面的时间。", true),
        visit("willows", "evening", "在湖边吹风，慢慢结束周末。")
      ]
    }
  ],
  candidate_items: [
    {
      id: "candidate_museum",
      place_id: "place_museum",
      title: "浙江省博物馆",
      type: "attraction",
      priority: "backup",
      notes: "北岸雨天备选，想逛孤山馆区。"
    },
    {
      id: "candidate_silk",
      place_id: "place_silk",
      title: "中国丝绸博物馆",
      type: "attraction",
      priority: "backup",
      notes: "南岸备选，留半天看看织物和服饰。"
    }
  ],
  travelers: [],
  trip_expenses: [],
  alternative_groups: []
};
