const HAUPTSTRASSE = {
  type: "Feature",
  geometry: { type: "Point", coordinates: [6.73, 51.56] },
  properties: {
    type: "house",
    street: "Hauptstraße",
    housenumber: "12a",
    postcode: "46535",
    city: "Dinslaken",
    country: "Deutschland",
    countrycode: "DE",
  },
};

const FELDWEG = {
  type: "Feature",
  geometry: { type: "Point", coordinates: [6.74, 51.57] },
  properties: {
    type: "house",
    street: "Feldweg",
    housenumber: "3",
    city: "Dinslaken",
    country: "Deutschland",
    countrycode: "DE",
  },
};

const commutePoints = new Map([
  ["hauptstraße 12a, 46535 dinslaken", HAUPTSTRASSE.geometry.coordinates],
  ["marktstraße 5, 47051 duisburg", [6.76, 51.43]],
  ["werkweg 8, 46535 dinslaken", [6.81, 51.59]],
]);

const photon = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(process.env.PHOTON_PORT ?? 3003),
  routes: {
    "/health": () => Response.json({ status: "ok" }),
    "/api/": (request) => {
      const query = new URL(request.url).searchParams.get("q")?.toLowerCase() ?? "";
      if (query.includes("ausfall")) return Response.json({ message: "unavailable" }, { status: 503 });
      if (new URL(request.url).searchParams.get("limit") === "1") {
        const key = query.replace(/, deutschland$/, "");
        const coordinates = commutePoints.get(key);
        const [street, housenumber] = key.split(", ")[0]!.split(" ");
        const [postcode, city] = (key.split(", ")[1] ?? "").split(" ");
        return Response.json({
          type: "FeatureCollection",
          features: coordinates
            ? [
                {
                  type: "Feature",
                  geometry: { type: "Point", coordinates },
                  properties: { street, housenumber, postcode, city, countrycode: "DE" },
                },
              ]
            : [],
        });
      }
      return Response.json({
        type: "FeatureCollection",
        features: query.includes("hauptstr") ? [HAUPTSTRASSE] : query.includes("feldweg") ? [FELDWEG] : [],
      });
    },
    "/route": {
      POST: async (request) => {
        const { locations, costing, costing_options, units } = (await request.json()) as {
          locations: { lat: number; lon: number }[];
          costing: string;
          costing_options: { auto: { shortest: boolean } };
          units: string;
        };
        if (
          costing !== "auto" ||
          costing_options?.auto?.shortest !== true ||
          units !== "kilometers" ||
          locations?.length !== 2 ||
          locations[1]?.lon !== 6.81 ||
          locations[1]?.lat !== 51.59
        ) {
          return Response.json({ error: "Invalid route" }, { status: 400 });
        }
        const length = locations[0]?.lon === 6.81 ? 0.61 : locations[0]?.lon === 6.73 ? 12.7 : 18.4;
        return Response.json({ trip: { summary: { length } } });
      },
    },
    "/de/FullTextSearch": (request) => {
      const searchTerm = new URL(request.url).searchParams.get("searchTerm")?.toLowerCase() ?? "";
      if (searchTerm.includes("ausfall")) return Response.json({ message: "unavailable" }, { status: 503 });
      return Response.json([]);
    },
  },
  fetch: () => Response.json({ error: "Not found" }, { status: 404 }),
});

console.log(`Mock Photon, Valhalla and OpenPLZ service listening on ${photon.url}`);
