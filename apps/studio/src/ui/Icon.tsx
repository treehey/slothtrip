const paths = {
  focus: "M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  play: "M6 4v16l14-8z",
  reset: "M3 4v6h6M3 10a9 9 0 1 1 2 8",
  book: "M12 6C8 3 4 4 2 5v14c3-1 6-2 10 1 4-3 7-2 10-1V5c-2-1-6-2-10 1Zm0 0v14",
  route:
    "M6 4a2 2 0 1 0 0 4 2 2 0 1 0 0-4Zm2 2h9a3 3 0 0 1 0 6H7a3 3 0 0 0 0 6h9m2-2a2 2 0 1 0 0 4 2 2 0 1 0 0-4Z",
  star: "m12 3 2.95 5.95 6.55.94-4.75 4.64L17.9 21 12 17.93 6.1 21l1.15-6.47L2.5 9.89l6.55-.94Z",
  back: "M20 12H4m6-6-6 6 6 6",
  up: "M12 20V4m-6 6 6-6 6 6",
  down: "M12 4v16m-6-6 6 6 6-6",
  right: "m9 5 7 7-7 7",
  close: "m6 6 12 12M6 18 18 6",
  import: "M4 14v4q0 2 2 2h12q2 0 2-2v-4M12 3v12m-5-5 5 5 5-5",
  export: "M4 14v4q0 2 2 2h12q2 0 2-2v-4M12 15V3M7 8l5-5 5 5",
  folder: "M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v10H3Zm1 5h16",
  check: "m4 12 5 5L20 6",
  copy: "M8 8h12v13H8zM4 16H3V3h12v2",
  plus: "M12 5v14M5 12h14",
  ai: "M10 3c1 7 2 8 8 9-6 1-7 2-8 9-1-7-2-8-8-9 6-1 7-2 8-9Zm9-1v6m-3-3h6",
  people: "M11 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM1 20v-2c0-6 13-6 13 0v2M16 4c4 0 4 7 0 7m1 3q5 0 5 6",
  lock: "M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3m-4 4v3",
  date: "M4 5h16v16H4zM8 3v5m8-5v5M4 11h16m-12 4h1m4 0h1",
  pin: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  undo: "M4 10h10a6 6 0 0 1 0 12h-3M9 5l-5 5 5 5",
  redo: "M20 10H10a6 6 0 0 0 0 12h3m2-17 5 5-5 5",
  history: "M3 10A9 9 0 1 1 5 18M3 4v6h6m3-3v6l3 2",
  flag: "M5 22V4c5-4 9 4 15 0v10c-6 4-10-4-15 0",
  alert: "M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18Zm0 5v5m0 3v.1",
  coin: "M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20ZM8 7l4 5 4-5M8 12h8m-8 3h8m-4-3v6",
  train: "M5 16V6q0-3 7-3t7 3v10q0 2-2 2H7q-2 0-2-2Zm0-5h14m-11 3h1m6 0h1M8 18l-3 3m11-3 3 3",
  peak: "M2 19 10 5l5 9 3-5 5 10Zm5-8 3 2 3-2",
  meal: "M4 3v6q3 5 6 0V3M7 3v18M19 3q-6 3-4 11h4m0-11v18",
  bed: "M3 5v15m18 0v-7H3m4 0V8h4q2 0 2 5m1 0V8h4q3 0 3 5",
  cup: "M4 8h13v6a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6ZM17 9h2a3 3 0 0 1 0 6h-2M8 3v2m5-2v2",
  car: "M3 17v-6l3-6h12l3 6v6H3Zm0-6h18M6 14h1m10 0h1M5 17v2m14-2v2",
  edit: "m4 16-1 5 5-1L21 7l-4-4Zm10-10 4 4",
  drag: "M9 5v1m6-1v1m-6 5v1m6-1v1m-6 5v1m6-1v1",
  home: "M3 11 12 3l9 8m-16-1v11h14V10M10 21v-6h4v6",
  list: "M3 6h1m4 0h13M3 12h1m4 0h13M3 18h1m4 0h13"
};
export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={name === "drag" ? 3 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function Brand() {
  return (
    <span className="brand">
      <svg width="39" height="39" viewBox="0 0 48 48" aria-hidden="true">
        <path fill="#143f36" d="M2 26C2 10 13 3 24 3s22 8 22 23c0 11-9 18-22 18S2 37 2 26Z" />
        <path fill="#fff1ce" d="M7 26C5 14 19 9 24 16c5-7 19-2 17 10-1 7-9 13-17 13S8 33 7 26" />
        <path
          fill="#a3704a"
          d="M7 23c5-6 12-5 12 0 0 3-4 7-9 9q-3-3-3-9m34 0c-5-6-12-5-12 0 0 3 4 7 9 9q3-3 3-9"
        />
        <g fill="#143f36">
          <circle cx="15" cy="23" r="2.5" />
          <circle cx="33" cy="23" r="2.5" />
          <ellipse cx="24" cy="27" rx="3" ry="2" />
        </g>
        <path
          d="M19 31q5 5 10 0"
          fill="none"
          stroke="#143f36"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
      SlothTrip
    </span>
  );
}
