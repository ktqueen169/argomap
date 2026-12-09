const MAP_WIDTH = 3000,
	MAP_HEIGHT = 3000;
const MAP_BUFFER = 1000;
const GATE_WIDTH = 3000,
	GATE_HEIGHT = 3000,
	GATE_OFFSET_X = 150,
	GATE_OFFSET_Y = 0;
const EDGE_POPUP_OPTIONS = {
	autoPan: true,
	keepInView: false,
	autoPanPadding: L.point(140, 140),
	autoPanPaddingTopLeft: L.point(140, 140),
	autoPanPaddingBottomRight: L.point(140, 140),
};
const TOP_EDGE_POPUP_Y = -1200;
const TOP_EDGE_POPUP_OFFSET = L.point(0, 300);
const LEFT_EDGE_POPUP_X = -1200;
const RIGHT_EDGE_POPUP_X = 1200;
const SIDE_EDGE_POPUP_OFFSET_X = 180;
const WORLD_MIN_X = MAP_BUFFER - GATE_WIDTH + GATE_OFFSET_X;
const WORLD_MAX_X = MAP_BUFFER + MAP_WIDTH + (GATE_WIDTH - GATE_OFFSET_X);
const WORLD_MIN_Y = 0;
const WORLD_MAX_Y = MAP_HEIGHT + MAP_BUFFER * 2;
const WORLD_CENTER_Y = MAP_BUFFER + MAP_HEIGHT / 2;
const WORLD_CENTER_X = MAP_BUFFER + MAP_WIDTH / 2;

function px([y, x]) {
	return [WORLD_CENTER_Y - y, WORLD_CENTER_X + x];
}

function popupOptionsForLocation(loc) {
	const options = { ...EDGE_POPUP_OPTIONS };
	if (!Array.isArray(loc.pos)) return options;

	const [y, x] = loc.pos;
	let offsetX = 0;
	let offsetY = 0;

	if (y <= TOP_EDGE_POPUP_Y) {
		offsetY = TOP_EDGE_POPUP_OFFSET.y;
	}
	if (x <= LEFT_EDGE_POPUP_X) {
		offsetX = SIDE_EDGE_POPUP_OFFSET_X;
	}
	if (x >= RIGHT_EDGE_POPUP_X) {
		offsetX = -SIDE_EDGE_POPUP_OFFSET_X;
	}
	if (offsetX || offsetY) {
		options.offset = L.point(offsetX, offsetY);
	}

	return options;
}

const bounds = [
	[WORLD_MIN_Y, WORLD_MIN_X],
	[WORLD_MAX_Y, WORLD_MAX_X],
];
const gateImageBounds = [
	[MAP_BUFFER + GATE_OFFSET_Y, MAP_BUFFER - GATE_WIDTH + GATE_OFFSET_X],
	[MAP_BUFFER + GATE_HEIGHT + GATE_OFFSET_Y, MAP_BUFFER + GATE_OFFSET_X],
];
const imageBounds = [
	[MAP_BUFFER, MAP_BUFFER],
	[MAP_BUFFER + MAP_HEIGHT, MAP_BUFFER + MAP_WIDTH],
];
const map = L.map("map", {
	crs: L.CRS.Simple,
	tap: true,
	closePopupOnClick: false,
	zoomControl: false,
	minZoom: -2,
	maxZoom: 2,
	maxBounds: bounds,
	maxBoundsViscosity: 0.3,
});
map.setView([WORLD_CENTER_Y, WORLD_CENTER_X], map.getBoundsZoom(imageBounds));
L.control.zoom({ position: "bottomleft" }).addTo(map);
L.imageOverlay("images/gate.png", gateImageBounds, {
	className: "gate-map-image",
}).addTo(map);
L.imageOverlay("images/3k.png", imageBounds).addTo(map);

let editorMode = false,
	debugMarker = null,
	hiddenPreviewMarker = null;
let suppressNextMapClick = false;
let RAW_LOCATIONS = [];

function setEditorMode(enabled) {
	editorMode = !!enabled;
	const button = document.getElementById("editor-mode-toggle");
	if (button) button.setAttribute("aria-pressed", String(editorMode));
	if (editorMode) {
		if (map.hasLayer(districtsLayer)) map.removeLayer(districtsLayer);
	}
	if (!editorMode && debugMarker) {
		map.removeLayer(debugMarker);
		debugMarker = null;
	}
}

map.on("click", (e) => {
	hideSearchResults();
	if (editorMode) {
		const y = WORLD_CENTER_Y - e.latlng.lat;
		const x = e.latlng.lng - WORLD_CENTER_X;
		console.log(`pos: [${Math.round(y)}, ${Math.round(x)}]`);

		if (debugMarker) map.removeLayer(debugMarker);
		debugMarker = L.marker(e.latlng)
			.addTo(map)
			.bindPopup(
				`<span style="color:#fff;">pos: [${Math.round(y)}, ${Math.round(x)}]</span>`,
				EDGE_POPUP_OPTIONS,
			)
			.openPopup();
	} else {
		if (suppressNextMapClick) {
			suppressNextMapClick = false;
			return;
		}
		clearDistrict();
	}
});

const categoryGroups = {},
	markerMap = {};
Object.keys(CATEGORIES).forEach((c) => {
	categoryGroups[c] = L.layerGroup().addTo(map);
});

let activeDistrict = null;
let layersControl = null;
const districtPolygons = {};
const districtsLayer = L.layerGroup().addTo(map);

map.on("overlayadd", (e) => {
	if (e.layer === districtsLayer && editorMode) {
		setEditorMode(false);
	}
});

function districtAccent1Color(district) {
	return district.accent1 || district.accent || "#5a6672";
}

function addWorldFilterUtilities(container) {
	const utilities = document.createElement("div");
	utilities.className = "filter-utilities";
	const details = document.createElement("details");
	const summary = document.createElement("summary");
	summary.textContent = "Districts";
	details.append(summary);
	DISTRICTS.forEach((district) => {
		const button = document.createElement("button");
		button.type = "button";
		button.className = "district-toggle";
		button.dataset.district = district.id;
		const text = document.createElement("span");
		text.className = "district-toggle-text";
		text.textContent = district.id === "Throat" ? "The Throat" : district.label;
		button.appendChild(text);
		button.style.setProperty("--district-color", districtAccent1Color(district));
		button.style.setProperty("--district-accent2", district.accent2 || districtAccent1Color(district));
		button.style.setProperty("--district-accent3", district.accent3 || districtAccent1Color(district));
		button.addEventListener("click", () => {
			const polygon = districtPolygons[district.id];
			if (map.hasLayer(districtsLayer) && districtsLayer.hasLayer(polygon)) {
				districtsLayer.removeLayer(polygon);
			} else {
				setEditorMode(false);
				districtsLayer.addLayer(polygon);
				districtsLayer.addTo(map);
			}
			syncDistrictButtons();
		});
		details.appendChild(button);
	});
	utilities.append(details);
	container.append(utilities);
}

function syncDistrictButtons() {
	const visible = map.hasLayer(districtsLayer);
	document.querySelectorAll(".district-toggle[data-district]").forEach((button) => {
		button.setAttribute("aria-pressed", String(visible && districtsLayer.hasLayer(
			districtPolygons[button.dataset.district],
		)));
	});
}

function districtStyle(district, selected) {
	const base = districtAccent1Color(district);
	return {
		color: base,
		weight: selected ? 3 : 1,
		lineCap: "round",
		lineJoin: "round",
		fillColor: base,
		fillOpacity: selected ? 0.5 : 0.22,
	};
}

function applyDistrictStyles() {
	DISTRICTS.forEach((district) => {
		const polygon = districtPolygons[district.id];
		if (!polygon) return;
		polygon.setStyle(districtStyle(district, activeDistrict === district.id));
	});
}

function collapseLayersControl() {
	const details = layersControl?.getContainer().querySelector("details");
	if (details) details.open = false;
}

function clearDistrict() {
	activeDistrict = null;
	applyDistrictStyles();
}

function prefersReducedMotion() {
	return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function centerMapOn(latLng, zoom) {
	map.setView(latLng, zoom, {
		animate: !prefersReducedMotion(),
		duration: 0.9,
		easeLinearity: 0.18,
	});
}

function openLocationById(locId, floorIndex = null, center = true) {
	const entry = markerMap[locId];
	if (!entry) return false;
	const marker = entry.marker;
	if (Number.isInteger(floorIndex)) {
		marker._openFloorIndex = floorIndex;
	} else {
		delete marker._openFloorIndex;
	}
	if (center) centerMapOn(marker.getLatLng(), 1);
	if (
		Number.isInteger(floorIndex) &&
		typeof marker.isPopupOpen === "function" &&
		marker.isPopupOpen()
	) {
		marker.closePopup();
	}
	marker.openPopup();
	updateUrlParams({
		loc: locId,
		district: null,
		floor: Number.isInteger(floorIndex) ? String(floorIndex) : null,
	});
	return true;
}

function openHiddenLocationById(locId) {
	if (locId === "lithos" && markerMap.lithos) {
		return openLocationById(locId);
	}
	const raw = RAW_LOCATIONS.find(
		(loc) => loc?.id === locId && loc.hidden === true,
	);
	const loc = sanitizeLocation(raw);
	if (!loc) return false;
	if (hiddenPreviewMarker) {
		map.removeLayer(hiddenPreviewMarker);
		hiddenPreviewMarker = null;
	}
	const district = districtForLocation(loc);
	hiddenPreviewMarker = L.marker(px(loc.pos), {
		icon: makeIcon(loc.cat, district),
	})
		.bindPopup(makePopup(loc), popupOptionsForLocation(loc))
		.addTo(map);
	centerMapOn(hiddenPreviewMarker.getLatLng(), 1);
	hiddenPreviewMarker.openPopup();
	return true;
}

window.openHiddenLocationById = openHiddenLocationById;
window.getLithosEntrance = () => markerMap.lithos?.loc || null;

function openDistrictById(districtId) {
	const polygon = districtPolygons[districtId];
	const district = DISTRICT_INDEX[districtId];
	if (!polygon || !district) return false;
	activeDistrict = district.id;
	applyDistrictStyles();
	polygon.bringToFront();
	map.fitBounds(polygon.getBounds(), { maxZoom: 1, padding: [30, 30] });
	polygon.openPopup(polygon.getBounds().getCenter());
	updateUrlParams({ district: districtId, loc: null, floor: null });
	return true;
}

function applyDeepLinkFromUrl() {
	let url;
	try {
		url = new URL(window.location.href);
	} catch {
		return;
	}
	const loc = url.searchParams.get("loc");
	const district = url.searchParams.get("district");
	const floorRaw = url.searchParams.get("floor");
	const floor = floorRaw !== null ? Number.parseInt(floorRaw, 10) : null;
	if (
		loc &&
		openLocationById(loc, Number.isInteger(floor) ? floor : null, true)
	)
		return;
	if (district) openDistrictById(district);
}

function renderMapData() {
	districtsLayer.clearLayers();
	Object.keys(districtPolygons).forEach((id) => delete districtPolygons[id]);
	Object.keys(markerMap).forEach((id) => delete markerMap[id]);
	Object.values(categoryGroups).forEach((group) => group.clearLayers());
	activeDistrict = null;

	DISTRICTS.forEach((district) => {
		const latLngs = district.points.map((ring) => ring.map((pt) => px(pt)));
		const polygon = L.polygon(latLngs, {
			...districtStyle(district, false),
			className: "district-overlay",
		})
			.bindPopup(makeDistrictPopup(district), EDGE_POPUP_OPTIONS)
			.bindTooltip(district.label, { sticky: true })
			.addTo(districtsLayer);
		polygon.on("click", (e) => {
			if (editorMode) {
				polygon.closePopup();
				map.closePopup();
				L.DomEvent.stop(e);
				return;
			}
			activeDistrict = district.id;
			applyDistrictStyles();
			polygon.bringToFront();
			polygon.openPopup(e.latlng);
			updateUrlParams({ district: district.id, loc: null, floor: null });
			suppressNextMapClick = true;
			L.DomEvent.stop(e);
		});
		districtPolygons[district.id] = polygon;
	});

	LOCATIONS.forEach((loc) => {
		const district = districtForLocation(loc);
		const marker = L.marker(px(loc.pos), {
			icon: makeIcon(loc.cat, district),
		}).bindPopup(makePopup(loc), popupOptionsForLocation(loc));
		marker.on("click", () =>
			updateUrlParams({ loc: loc.id, district: null, floor: null }),
		);
		categoryGroups[loc.cat].addLayer(marker);
		markerMap[loc.id] = { marker, loc };
	});

	const lithos = sanitizeLocation(RAW_LOCATIONS.find(
		(loc) => loc?.id === "lithos" && loc.hidden === true,
	));
	if (lithos) {
		const padding = 140;
		const regions = [imageBounds, gateImageBounds];
		const zoom = map.getMinZoom();
		const occupied = [];
		map.eachLayer((layer) => {
			if (layer instanceof L.Marker) occupied.push(map.project(layer.getLatLng(), zoom));
		});
		let position;
		let bestClearance = -1;
		for (let attempt = 0; attempt < 300; attempt += 1) {
			const region = regions[Math.floor(Math.random() * regions.length)];
			const candidate = [
				region[0][0] + padding + Math.random() * (region[1][0] - region[0][0] - 2 * padding),
				region[0][1] + padding + Math.random() * (region[1][1] - region[0][1] - 2 * padding),
			];
			const point = map.project(candidate, zoom);
			const clearance = Math.min(Infinity, ...occupied.map((pin) => point.distanceTo(pin)));
			if (clearance > bestClearance) {
				position = candidate;
				bestClearance = clearance;
			}
			if (clearance >= 48) break;
		}
		const marker = L.marker(position, {
			icon: makeIcon(lithos.cat, districtForLocation(lithos)),
			title: "Lithos",
			keyboard: true,
			zIndexOffset: 350,
		}).bindPopup(makePopup(lithos), EDGE_POPUP_OPTIONS).addTo(map);
		marker.on("click", () => updateUrlParams({ loc: lithos.id, district: null, floor: null }));
		markerMap.lithos = { marker, loc: lithos };
	}

	if (layersControl) map.removeControl(layersControl);
	const categories = Object.fromEntries(
		Object.entries(CATEGORIES).filter(([id]) => id !== "portals"),
	);
	layersControl = createMapFilters(map, categories, categoryGroups, {
		addUtilities: addWorldFilterUtilities,
		sync: syncDistrictButtons,
	});
}

async function loadWorldData() {
	const [districtsRes, locationsIndexRes] = await Promise.all([
		fetch("./data/districts.json"),
		fetch("./data/locations/index.json"),
	]);
	if (!districtsRes.ok)
		throw new Error(`Failed to load districts data: ${districtsRes.status}`);
	if (!locationsIndexRes.ok)
		throw new Error(
			`Failed to load locations index: ${locationsIndexRes.status}`,
		);
	const locationFiles = await locationsIndexRes.json();
	if (!Array.isArray(locationFiles))
		throw new Error("Locations index must be a JSON array of filenames");
	const locationResponses = await Promise.all(
		locationFiles.map((file) => fetch(`./data/locations/${file}`)),
	);
	locationResponses.forEach((res, i) => {
		if (!res.ok)
			throw new Error(
				`Failed to load locations file "${locationFiles[i]}": ${res.status}`,
			);
	});
	const locationArrays = await Promise.all(
		locationResponses.map((res) => res.json()),
	);
	const mergedLocations = [];
	locationArrays.forEach((payload, i) => {
		if (!Array.isArray(payload))
			throw new Error(
				`Locations file "${locationFiles[i]}" must be a JSON array`,
			);
		mergedLocations.push(...payload);
	});
	const raw = {
		districts: await districtsRes.json(),
		locations: mergedLocations,
	};
	RAW_LOCATIONS = mergedLocations;
	const data = parseWorldData(raw);
	DISTRICTS = data.districts;
	LOCATIONS = data.locations;
	DISTRICT_INDEX = Object.fromEntries(DISTRICTS.map((r) => [r.id, r]));
	renderMapData();
	map.fire("worlddataready");
	if (!deepLinkApplied) {
		applyDeepLinkFromUrl();
		deepLinkApplied = true;
	}
}

loadWorldData().catch((err) => {
	console.error(err);
	const details = err && err.message ? `\n\nDetails: ${err.message}` : "";
	alert(
		`Could not load map data from data/districts.json or data/locations/index.json.${details}`,
	);
});

window.addEventListener("popstate", () => {
	applyDeepLinkFromUrl();
});

document.getElementById("editor-mode-toggle").addEventListener("click", () => {
	setEditorMode(!editorMode);
});

bindSearchHandlers();

map.on("popupopen", (e) => {
	collapseLayersControl();
	const el = e.popup.getElement();
	const btns = el.querySelectorAll(".vtab-btn");
	const panels = el.querySelectorAll(".floor-panel");

	btns.forEach((b) => {
		b.onclick = () => {
			btns.forEach((x) => x.classList.remove("active"));
			b.classList.add("active");

			panels.forEach((p) => {
				p.style.display = p.dataset.i === b.dataset.i ? "block" : "none";
			});
		};
	});

	const source = e.popup._source;
	if (source && Number.isInteger(source._openFloorIndex)) {
		const targetBtn = el.querySelector(
			`.vtab-btn[data-i="${source._openFloorIndex}"]`,
		);
		if (targetBtn) targetBtn.click();
		delete source._openFloorIndex;
	}
});
