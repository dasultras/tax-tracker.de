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

const photon = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(process.env.PHOTON_PORT ?? 3003),
  routes: {
    "/health": () => Response.json({ status: "ok" }),
    "/api/": (request) => {
      const query = new URL(request.url).searchParams.get("q")?.toLowerCase() ?? "";
      if (query.includes("ausfall")) return Response.json({ message: "unavailable" }, { status: 503 });
      return Response.json({
        type: "FeatureCollection",
        features: query.includes("hauptstr") ? [HAUPTSTRASSE] : query.includes("feldweg") ? [FELDWEG] : [],
      });
    },
    "/de/FullTextSearch": (request) => {
      const searchTerm = new URL(request.url).searchParams.get("searchTerm")?.toLowerCase() ?? "";
      if (searchTerm.includes("ausfall")) return Response.json({ message: "unavailable" }, { status: 503 });
      return Response.json([]);
    },
  },
  fetch: () => Response.json({ error: "Not found" }, { status: 404 }),
});

console.log(`Mock Photon and OpenPLZ service listening on ${photon.url}`);
