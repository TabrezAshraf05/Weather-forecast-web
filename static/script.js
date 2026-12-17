// ========================================
// WEATHER APPLICATION - MAIN JAVASCRIPT
// Corrected full version
// ========================================

"use strict";

// ========================================
// GET HTML ELEMENTS
// ========================================

const $ = (id) => document.getElementById(id);

const minTempStats = $("minTempStats");
const maxTempStats = $("maxTempStats");
const avgTemp = $("avgTemp");
const minTemp = $("minTemp");
const maxTemp = $("maxTemp");
const avgHumidity = $("avgHumidity");

const visibility = $("visibility");
const windDirection = $("windDirection");
const cloudiness = $("cloudiness");

const cityInput = $("city");
const searchBtn = $("searchBtn");
const locationBtn = $("locationBtn");

const cityName = $("cityName");
const temperature = $("temperature");
const description = $("description");
const humidity = $("humidity");
const wind = $("wind");
const pressure = $("pressure");
const feelsLike = $("feelsLike");
const weatherIcon = $("weatherIcon");

const hourlyContainer = $("hourlyContainer");
const hourlyCards = $("hourlyCards");
const forecastSection = $("forecastSection");
const forecastContainer = $("forecastContainer");
const sunriseTime = $("sunriseTime");
const sunsetTime = $("sunsetTime");

const aqiValue = $("aqiValue");
const aqiStatus = $("aqiStatus");
const pm25 = $("pm25");
const pm10 = $("pm10");

// ========================================
// SHARED HELPERS
// ========================================

function setText(element, value) {
    if (element) element.textContent = value;
}

function safeNumber(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
}

function getWeatherIconEmoji(iconCode) {
    const icons = {
        "01d": "☀️", "01n": "🌙",
        "02d": "🌤️", "02n": "☁️🌙",
        "03d": "☁️", "03n": "☁️",
        "04d": "☁️", "04n": "☁️",
        "09d": "🌧️", "09n": "🌧️",
        "10d": "🌦️", "10n": "🌧️",
        "11d": "⛈️", "11n": "⛈️",
        "13d": "❄️", "13n": "❄️",
        "50d": "🌫️", "50n": "🌫️"
    };
    return icons[iconCode] || "🌤️";
}

function updateWeatherIcon(data) {
    if (!weatherIcon || !data?.weather?.[0]) return;

    const iconCode = data.weather[0].icon || "";
    const altText = data.weather[0].description || "Weather icon";

    weatherIcon.style.display = "none";
    weatherIcon.removeAttribute("src");
    weatherIcon.alt = altText;

    let emoji = $("weatherEmoji");
    if (!emoji) {
        emoji = document.createElement("div");
        emoji.id = "weatherEmoji";
        weatherIcon.insertAdjacentElement("afterend", emoji);
    }

    emoji.textContent = getWeatherIconEmoji(iconCode);
    emoji.style.display = "block";
    emoji.style.fontSize = "clamp(54px, 8vw, 85px)";
    emoji.style.textAlign = "center";
    emoji.setAttribute("aria-label", altText);
}

async function readJsonResponse(response) {
    let data;
    try {
        data = await response.json();
    } catch {
        throw new Error("Server returned an invalid response.");
    }
    if (!response.ok) {
        throw new Error(data?.error || `Request failed (${response.status})`);
    }
    return data;
}

// ========================================
// MINIMUM AND MAXIMUM TEMPERATURE
// ========================================

function updateTemperatureRange(data) {
    if (!data?.main) return;
    setText(minTemp, Math.round(safeNumber(data.main.temp_min)));
    setText(maxTemp, Math.round(safeNumber(data.main.temp_max)));
}

// ========================================
// SUNRISE AND SUNSET
// ========================================

function updateSunTimes(data) {
    if (!data?.sys || data.sys.sunrise == null || data.sys.sunset == null) return;

    const timezone = safeNumber(data.timezone, 0);

    function formatSunTime(timestamp) {
        const date = new Date((safeNumber(timestamp) + timezone) * 1000);
        return date.toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
            timeZone: "UTC"
        });
    }

    setText(sunriseTime, formatSunTime(data.sys.sunrise));
    setText(sunsetTime, formatSunTime(data.sys.sunset));
}

// ========================================
// CHANGE WEATHER BACKGROUND
// ========================================

function changeWeatherBackground(weatherMain, iconCode = "") {
    document.body.classList.remove(
        "weather-clear", "weather-clouds", "weather-rain",
        "weather-thunderstorm", "weather-snow", "weather-mist",
        "weather-night"
    );

    if (!weatherMain) return;

    if (String(iconCode).endsWith("n")) {
        document.body.classList.add("weather-night");
        return;
    }

    const weather = String(weatherMain).toLowerCase();

    if (weather === "clear") {
        document.body.classList.add("weather-clear");
    } else if (weather === "clouds") {
        document.body.classList.add("weather-clouds");
    } else if (weather === "rain" || weather === "drizzle") {
        document.body.classList.add("weather-rain");
    } else if (weather === "thunderstorm") {
        document.body.classList.add("weather-thunderstorm");
    } else if (weather === "snow") {
        document.body.classList.add("weather-snow");
    } else if ([
        "mist", "fog", "haze", "smoke", "dust",
        "sand", "ash", "squall", "tornado"
    ].includes(weather)) {
        document.body.classList.add("weather-mist");
    }
}

// ========================================
// CURRENT WEATHER UI
// ========================================

function updateCurrentWeatherUI(data) {
    if (!data?.main || !data?.weather?.[0]) {
        throw new Error("Weather data is incomplete.");
    }

    setText(cityName, data.name || "Selected Location");
    if (cityName && data.state) {
        cityName.textContent += ", " + data.state;
    }

    setText(temperature, `${Math.round(safeNumber(data.main.temp))} °C`);
    setText(description, data.weather[0].description || "--");
    setText(feelsLike, Math.round(safeNumber(data.main.feels_like)));
    setText(humidity, data.main.humidity ?? "--");
    setText(wind, Math.round(safeNumber(data.wind?.speed) * 3.6));
    setText(pressure, data.main.pressure ?? "--");

    updateWeatherIcon(data);
    changeWeatherBackground(data.weather[0].main, data.weather[0].icon);
    updateSunTimes(data);
    updateTemperatureRange(data);
    updateWeatherAlerts(data);
    updateExtraWeather(data);
    updateWeatherMap(data);
    updateHealthWeatherTips(data);
}

// ========================================
// SEARCH BUTTON + ENTER KEY
// ========================================

async function handleCitySearch() {
    const city = cityInput?.value.trim();

    if (!city) {
        alert("Please enter city or village name");
        cityInput?.focus();
        return;
    }

    localStorage.setItem("lastWeatherCity", city);
    await getWeather(city);
}

if (searchBtn) {
    searchBtn.addEventListener("click", handleCitySearch);
}

if (cityInput) {
    cityInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            event.preventDefault();
            handleCitySearch();
        }
    });
}

// ========================================
// SEARCH WEATHER
// ========================================

async function getWeather(city) {
    try {
        console.log("Searching:", city);

        const response = await fetch(`/weather/${encodeURIComponent(city)}`);
        const data = await readJsonResponse(response);

        console.log("WEATHER DATA:", data);
        updateCurrentWeatherUI(data);

        const resolvedCity = data.name || city;
        await Promise.allSettled([
            getAirQuality(resolvedCity),
            getHourlyForecast(resolvedCity),
            getForecast(resolvedCity)
        ]);

        localStorage.setItem("lastWeatherCity", resolvedCity);
    } catch (error) {
        console.error("Weather Error:", error);
        alert(error.message || "Something went wrong. Please try again.");
    }
}

// ========================================
// GET WEATHER FROM CURRENT LOCATION
// ========================================

async function getLocationWeather(position) {
    const latitude = position?.coords?.latitude;
    const longitude = position?.coords?.longitude;

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        alert("Your location coordinates are not available.");
        return;
    }

    console.log("Latitude:", latitude, "Longitude:", longitude);

    try {
        const response = await fetch(`/weather/location/${latitude}/${longitude}`);
        const data = await readJsonResponse(response);

        console.log("LOCATION WEATHER:", data);
        updateCurrentWeatherUI(data);

        const resolvedCity = data.name || "";
        if (resolvedCity) {
            localStorage.setItem("lastWeatherCity", resolvedCity);
            if (cityInput) cityInput.value = resolvedCity;

            await Promise.allSettled([
                getAirQuality(resolvedCity),
                getHourlyForecast(resolvedCity),
                getForecast(resolvedCity)
            ]);
        }
    } catch (error) {
        console.error("Location Weather Error:", error);
        alert(error.message || "Unable to get weather data.");
    }
}

function showLocationError(error) {
    if (error?.code === 1) {
        alert("Location permission denied. Please allow location access.");
    } else if (error?.code === 2) {
        alert("Your location could not be determined.");
    } else if (error?.code === 3) {
        alert("Location request timed out. Please try again.");
    } else {
        alert("Unable to get your location.");
    }
}

if (locationBtn) {
    locationBtn.addEventListener("click", () => {
        if (!navigator.geolocation) {
            alert("Geolocation is not supported by your browser.");
            return;
        }

        navigator.geolocation.getCurrentPosition(
            getLocationWeather,
            showLocationError,
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
        );
    });
}

// ========================================
// AIR QUALITY INDEX (AQI)
// ========================================

async function getAirQuality(city) {
    try {
        console.log("Getting Air Quality for:", city);

        const response = await fetch(`/air-quality/${encodeURIComponent(city)}`);
        const data = await readJsonResponse(response);

        console.log("AIR QUALITY DATA:", data);

        const aqi = Number(data.aqi);
        if (Number.isFinite(aqi)) updateHealthTipsFromAQI(aqi);

        setText(aqiValue, Number.isFinite(aqi) ? `${aqi} / 5` : "--");
        setText(aqiStatus, data.aqi_label || "Unknown");

        const pm25Value = data.components?.pm2_5;
        setText(pm25, pm25Value != null ? Number(pm25Value).toFixed(2) : "--");

        const pm10Value = data.components?.pm10;
        setText(pm10, pm10Value != null ? Number(pm10Value).toFixed(2) : "--");

        console.log("AQI Updated Successfully");
    } catch (error) {
        console.error("Air Quality Error:", error);
        setText(aqiValue, "--");
        setText(aqiStatus, "Unavailable");
        setText(pm25, "--");
        setText(pm10, "--");
    }
}
// ========================================
// 5 DAY FORECAST
// ========================================

async function getForecast(city) {
    try {
        console.log("Getting forecast for:", city);

        const response = await fetch(`/forecast/${encodeURIComponent(city)}`);
        const data = await readJsonResponse(response);
        console.log("FORECAST DATA:", data);

        const forecastList = Array.isArray(data.forecast) ? data.forecast : [];
        updateWeatherStatistics(forecastList);

        if (!forecastContainer) return;

        forecastContainer.innerHTML = "";

        if (forecastList.length === 0) {
            forecastContainer.textContent = "No forecast data available.";
            return;
        }

        const dailyForecast = {};

        forecastList.forEach((item) => {
            if (!item.datetime) return;
            const date = item.datetime.split(" ")[0];

            if (!dailyForecast[date]) dailyForecast[date] = item;
            if (item.datetime.includes("12:00:00")) dailyForecast[date] = item;
        });

        const days = Object.values(dailyForecast).slice(0, 5);

        days.forEach((item) => {
            const card = document.createElement("div");
            card.className = "forecast-card";

            const date = new Date(String(item.datetime).replace(" ", "T"));
            const formattedDate = Number.isNaN(date.getTime())
                ? item.datetime
                : date.toLocaleDateString("en-IN", {
                    weekday: "short", day: "numeric", month: "short"
                });

            const temp = Math.round(safeNumber(item.temperature));
            const windSpeed = Math.round(safeNumber(item.wind_speed) * 3.6);

            const dateEl = document.createElement("div");
            dateEl.className = "forecast-date";
            dateEl.textContent = formattedDate;

            const image = document.createElement("img");
            image.src = `https://openweathermap.org/img/wn/${encodeURIComponent(item.icon || "01d")}@2x.png`;
            image.alt = item.description || "Weather";
            image.loading = "lazy";
            image.onerror = () => { image.style.display = "none"; };

            const tempEl = document.createElement("div");
            tempEl.className = "forecast-temp";
            tempEl.textContent = `${temp} °C`;

            const descEl = document.createElement("div");
            descEl.className = "forecast-description";
            descEl.textContent = item.description || "--";

            const humidityEl = document.createElement("p");
            humidityEl.textContent = `💧 Humidity: ${item.humidity ?? "--"}%`;

            const windEl = document.createElement("p");
            windEl.textContent = `💨 Wind: ${windSpeed} km/h`;

            card.append(dateEl, image, tempEl, descEl, humidityEl, windEl);
            forecastContainer.appendChild(card);
        });

        console.log("5-Day cards created:", days.length);
    } catch (error) {
        console.error("Forecast Error:", error);
        if (forecastContainer) {
            forecastContainer.textContent = "Unable to load forecast data.";
        }
    }
}

// ========================================
// HOURLY FORECAST
// ========================================

async function getHourlyForecast(city) {
    try {
        console.log("Getting hourly forecast for:", city);

        const response = await fetch(`/hourly/${encodeURIComponent(city)}`);
        const data = await readJsonResponse(response);
        console.log("HOURLY DATA:", data);

        const hourlyData = Array.isArray(data.hourly) ? data.hourly.slice(0, 8) : [];

        if (hourlyCards) hourlyCards.innerHTML = "";

        if (hourlyData.length === 0) {
            if (hourlyCards) hourlyCards.textContent = "No hourly forecast available.";
            return;
        }

        updateTemperatureGraph(hourlyData);
        if (!hourlyCards) return;

        hourlyData.forEach((item) => {
            const card = document.createElement("div");
            card.className = "hourly-card";

            const date = new Date(String(item.time || "").replace(" ", "T"));
            const time = Number.isNaN(date.getTime())
                ? (item.time || "--")
                : date.toLocaleTimeString("en-IN", {
                    hour: "numeric", minute: "2-digit"
                });

            const timeEl = document.createElement("div");
            timeEl.className = "hourly-time";
            timeEl.textContent = `🕐 ${time}`;

            const image = document.createElement("img");
            image.src = `https://openweathermap.org/img/wn/${encodeURIComponent(item.icon || "01d")}@2x.png`;
            image.alt = item.description || "Weather";
            image.loading = "lazy";
            image.onerror = () => { image.style.display = "none"; };

            const tempEl = document.createElement("h3");
            tempEl.textContent = `${Math.round(safeNumber(item.temperature))} °C`;

            const descEl = document.createElement("p");
            descEl.textContent = item.description || "--";

            const humidityEl = document.createElement("p");
            humidityEl.textContent = `💧 ${item.humidity ?? "--"}%`;

            const windEl = document.createElement("p");
            windEl.textContent = `💨 ${item.wind ?? "--"} km/h`;

            card.append(timeEl, image, tempEl, descEl, humidityEl, windEl);
            hourlyCards.appendChild(card);
        });

        console.log("Hourly cards created:", hourlyData.length);
    } catch (error) {
        console.error("Hourly Forecast Error:", error);
        if (hourlyCards) hourlyCards.textContent = "Unable to load hourly forecast.";
    }
}

// ========================================
// LIGHT / DARK THEME
// ========================================

(function setupTheme() {
    const root = document.documentElement;
    const savedTheme = localStorage.getItem("weather-theme");
    root.dataset.theme = savedTheme === "dark" ? "dark" : "light";

    let button = $("themeToggle");

    if (!button) {
        button = document.createElement("button");
        button.type = "button";
        button.id = "themeToggle";
        button.className = "theme-toggle";
        button.setAttribute("aria-label", "Toggle dark mode");

        const anchor = locationBtn || searchBtn;
        if (anchor?.parentElement) {
            anchor.parentElement.appendChild(button);
        } else {
            document.body.appendChild(button);
        }
    }

    function updateButton() {
        const dark = root.dataset.theme === "dark";
        button.textContent = dark ? "☀️" : "🌙";
        button.title = dark ? "Switch to light theme" : "Switch to dark theme";
        button.setAttribute("aria-label", button.title);
    }

    if (!button.dataset.themeBound) {
        button.dataset.themeBound = "true";
        button.addEventListener("click", () => {
            root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
            localStorage.setItem("weather-theme", root.dataset.theme);
            updateButton();
        });
    }

    updateButton();
})();

// ========================================
// MONGODB WEATHER SEARCH HISTORY
// ========================================

async function loadWeatherHistory() {
    const container = $("weatherHistory");
    if (!container) return;

    try {
        const response = await fetch("/weather-history");
        const data = await readJsonResponse(response);

        if (data.success === false) {
            throw new Error(data.error || "History could not be loaded");
        }

      const history = Array.isArray(data.history)
    ? [...data.history]
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        .slice(0, 6)
    : [];
    
        container.innerHTML = "";

        if (history.length === 0) {
            container.textContent = "No search history available.";
            return;
        }

        history.forEach((item) => {
            const card = document.createElement("div");
            card.className = "history-card";

            const city = document.createElement("h3");
            city.textContent = `📍 ${item.city || "Unknown location"}`;

            const details = document.createElement("p");
            details.textContent = `${item.state || ""} ${item.country || ""}`.trim();

            const temp = document.createElement("p");
            temp.textContent = `🌡️ ${item.temperature ?? "--"}°C`;

            const weather = document.createElement("p");
            weather.textContent = item.weather || "Weather unavailable";

            const date = document.createElement("small");
            date.textContent = item.created_at
                ? new Date(item.created_at).toLocaleString()
                : "";

            card.append(city, details, temp, weather, date);
            container.appendChild(card);
        });
    } catch (error) {
        console.error("History error:", error);
        container.textContent = "Unable to load search history.";
    }
}
// ========================================
// LOADING INDICATOR
// ========================================

(function setupWeatherLoader() {
    let pendingRequests = 0;
    let overlay = null;

    const style = document.createElement("style");
    style.textContent = `
        #weatherLoadingOverlay {
            position: fixed; inset: 0; z-index: 99999;
            display: none; align-items: center; justify-content: center;
            background: rgba(15, 23, 42, .28);
            backdrop-filter: blur(5px); -webkit-backdrop-filter: blur(5px);
        }
        #weatherLoadingOverlay .weather-loading-box {
            display: flex; flex-direction: column; align-items: center; gap: 14px;
            padding: 26px 34px; border: 1px solid rgba(255,255,255,.35);
            border-radius: 20px; background: rgba(255,255,255,.94);
            color: #0f172a; box-shadow: 0 18px 50px rgba(15,23,42,.22);
            font: 600 15px "Segoe UI", Arial, sans-serif;
        }
        html[data-theme="dark"] #weatherLoadingOverlay .weather-loading-box {
            background: rgba(22,34,55,.96); color: #edf4ff;
            border-color: rgba(164,190,230,.2);
        }
        #weatherLoadingOverlay .weather-loading-spinner {
            width: 42px; height: 42px; border: 4px solid rgba(59,130,246,.2);
            border-top-color: #3478f6; border-radius: 50%;
            animation: weatherLoadingSpin .8s linear infinite;
        }
        @keyframes weatherLoadingSpin { to { transform: rotate(360deg); } }
        @media (prefers-reduced-motion: reduce) {
            #weatherLoadingOverlay .weather-loading-spinner { animation-duration: 2s; }
        }
    `;
    document.head.appendChild(style);

    function createOverlay() {
        if (overlay) return;
        overlay = $("weatherLoadingOverlay");
        if (!overlay) {
            overlay = document.createElement("div");
            overlay.id = "weatherLoadingOverlay";
            overlay.setAttribute("role", "status");
            overlay.setAttribute("aria-live", "polite");
            overlay.innerHTML = `
                <div class="weather-loading-box">
                    <div class="weather-loading-spinner" aria-hidden="true"></div>
                    <span>Loading weather data...</span>
                </div>`;
            document.body.appendChild(overlay);
        }
    }

    function isWeatherRequest(url) {
        return /\/(weather|forecast|hourly|air-quality|weather-history)(\/|$)/.test(String(url));
    }

    if (typeof window.fetch === "function") {
        const originalFetch = window.fetch.bind(window);

        window.fetch = function (input, init) {
            const requestUrl = typeof input === "string"
                ? input
                : (input && input.url) ? input.url : "";

            if (!isWeatherRequest(requestUrl)) {
                return originalFetch(input, init);
            }

            createOverlay();
            pendingRequests += 1;
            if (overlay) overlay.style.display = "flex";

            return originalFetch(input, init).finally(() => {
                pendingRequests = Math.max(0, pendingRequests - 1);
                if (pendingRequests === 0 && overlay) overlay.style.display = "none";
            });
        };
    }

    createOverlay();
})();

// ========================================
// WEATHER ALERTS
// ========================================

function updateWeatherAlerts(data) {
    const alertContainer = $("weatherAlerts");
    if (!alertContainer || !data?.weather?.[0] || !data?.main) return;

    const weather = String(data.weather[0].main).toLowerCase();
    const temp = safeNumber(data.main.temp);
    const windSpeed = safeNumber(data.wind?.speed);
    const alerts = [];

    if (weather === "rain" || weather === "drizzle") {
        alerts.push({
            icon: "🌧️",
            title: "Rain Alert",
            message: "Rain is currently reported."
        });
    }

    if (weather === "thunderstorm") {
        alerts.push({
            icon: "⛈️",
            title: "Thunderstorm",
            message: "Thunderstorm conditions are reported."
        });
    }

    if (weather === "snow") {
        alerts.push({
            icon: "❄️",
            title: "Snow Alert",
            message: "Snowfall is currently reported."
        });
    }

    if (windSpeed >= 15) {
        alerts.push({
            icon: "💨",
            title: "High Wind",
            message: "Strong winds are currently reported."
        });
    }

    if (temp >= 40) {
        alerts.push({
            icon: "🔥",
            title: "High Temperature",
            message: "Temperature is 40°C or above."
        });
    }

    if (temp <= 5) {
        alerts.push({
            icon: "🥶",
            title: "Low Temperature",
            message: "Temperature is 5°C or below."
        });
    }

    if (alerts.length === 0) {
        alerts.push({
            icon: "✅",
            title: "No Weather Alert",
            message: "No selected alert conditions detected."
        });
    }

    alertContainer.innerHTML = "";

    alerts.forEach((alert) => {
        const card = document.createElement("div");
        card.className = "weather-detail";

        const icon = document.createElement("span");
        icon.className = "detail-icon";
        icon.textContent = alert.icon;

        const title = document.createElement("span");
        title.className = "detail-title";
        title.textContent = alert.title;

        const message = document.createElement("span");
        message.className = "detail-value";
        message.textContent = alert.message;

        card.append(icon, title, message);
        alertContainer.appendChild(card);
    });
}

// ========================================
// ADDITIONAL WEATHER DETAILS
// ========================================

function updateExtraWeather(data) {
    setText(
        visibility,
        data?.visibility != null
            ? (safeNumber(data.visibility) / 1000).toFixed(1)
            : "--"
    );

    if (windDirection) {
        const degrees = data?.wind?.deg;

        if (degrees != null) {
            const directions = [
                "North", "North-East", "East", "South-East",
                "South", "South-West", "West", "North-West"
            ];

            windDirection.textContent =
                directions[Math.round(safeNumber(degrees) / 45) % 8];
        } else {
            windDirection.textContent = "--";
        }
    }

    setText(
        cloudiness,
        data?.clouds?.all != null ? data.clouds.all : "--"
    );
}

// ========================================
// WEATHER STATISTICS
// ========================================

function updateWeatherStatistics(forecastList) {
    if (!Array.isArray(forecastList) || forecastList.length === 0) return;

    const temperatures = forecastList
        .map(item => Number(item.temperature))
        .filter(Number.isFinite);

    const humidities = forecastList
        .map(item => Number(item.humidity))
        .filter(Number.isFinite);

    if (temperatures.length) {
        const average =
            temperatures.reduce((a, b) => a + b, 0) / temperatures.length;

        setText(avgTemp, average.toFixed(1));
        setText(minTempStats, Math.min(...temperatures).toFixed(1));
        setText(maxTempStats, Math.max(...temperatures).toFixed(1));
    }

    if (humidities.length) {
        const averageHumidity =
            humidities.reduce((a, b) => a + b, 0) / humidities.length;

        setText(avgHumidity, Math.round(averageHumidity));
    }
}

// ========================================
// SIDEBAR - MENU & NAVIGATION
// ========================================

(function setupSidebar() {
    const sidebar = $("sidebar");
    const menuToggle = $("menuToggle");

    if (!sidebar || !menuToggle) return;

    menuToggle.setAttribute("aria-label", "Toggle sidebar");
    menuToggle.setAttribute("aria-expanded", "false");

    function closeSidebar() {
        sidebar.classList.remove("open");
        menuToggle.setAttribute("aria-expanded", "false");
    }

    menuToggle.addEventListener("click", (event) => {
        event.stopPropagation();

        const isOpen = sidebar.classList.toggle("open");
        menuToggle.setAttribute("aria-expanded", String(isOpen));
    });

    const navLinks = sidebar.querySelectorAll(".sidebar-nav a");

    navLinks.forEach((link) => {
        link.addEventListener("click", () => {
            if (window.innerWidth <= 720) {
                closeSidebar();
            }
        });
    });

    document.addEventListener("click", (event) => {
        if (
            window.innerWidth <= 720 &&
            sidebar.classList.contains("open") &&
            !sidebar.contains(event.target) &&
            !menuToggle.contains(event.target)
        ) {
            closeSidebar();
        }
    });

    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") closeSidebar();
    });

    window.addEventListener("resize", () => {
        if (window.innerWidth > 720) closeSidebar();
    });
})();

// ========================================
// TEMPERATURE GRAPH
// ========================================

let temperatureChart = null;

function updateTemperatureGraph(hourlyData) {
    const canvas = $("temperatureChart");

    if (!canvas || !Array.isArray(hourlyData) || hourlyData.length === 0) return;

    if (typeof Chart === "undefined") {
        console.error("Chart.js is not loaded.");
        return;
    }

    const graphData = hourlyData.slice(0, 8);

    const labels = graphData.map((item) => {
        const date = new Date(String(item.time || "").replace(" ", "T"));

        return Number.isNaN(date.getTime())
            ? (item.time || "--")
            : date.toLocaleTimeString("en-IN", {
                hour: "numeric",
                minute: "2-digit"
            });
    });

    const temperatures = graphData.map(
        item => safeNumber(item.temperature)
    );

    if (temperatureChart) {
        temperatureChart.destroy();
    }

    temperatureChart = new Chart(canvas, {
        type: "line",

        data: {
            labels,

            datasets: [{
                label: "Temperature °C",
                data: temperatures,
                borderColor: "#1597e5",
                backgroundColor: "rgba(21, 151, 229, 0.15)",
                borderWidth: 3,
                fill: true,
                tension: 0.4,
                pointRadius: 5,
                pointHoverRadius: 8,
                pointBackgroundColor: "#ffffff",
                pointBorderColor: "#1597e5",
                pointBorderWidth: 3
            }]
        },

        options: {
            responsive: true,
            maintainAspectRatio: false,

            plugins: {
                legend: {
                    display: true
                }
            },

            scales: {
                y: {
                    title: {
                        display: true,
                        text: "Temperature (°C)"
                    }
                },

                x: {
                    title: {
                        display: true,
                        text: "Time"
                    }
                }
            }
        }
    });
}
// ========================================
// LIVE WEATHER MAP
// ========================================

let weatherMap = null;
let weatherMarker = null;

function initializeWeatherMap() {
    const mapElement = $("weatherMap");
    if (!mapElement) return;

    if (typeof L === "undefined") {
        console.error("Leaflet map library not loaded.");
        return;
    }

    if (weatherMap) {
        setTimeout(() => weatherMap?.invalidateSize(), 100);
        return;
    }

    weatherMap = L.map(mapElement).setView([20.5937, 78.9629], 5);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19
    }).addTo(weatherMap);

    const temperatureLayer = L.tileLayer(
        "/weather-tile/temp_new/{z}/{x}/{y}",
        { opacity: 0.65, maxZoom: 18 }
    );

    const rainLayer = L.tileLayer(
        "/weather-tile/precipitation_new/{z}/{x}/{y}",
        { opacity: 0.65, maxZoom: 18 }
    );

    const cloudsLayer = L.tileLayer(
        "/weather-tile/clouds_new/{z}/{x}/{y}",
        { opacity: 0.65, maxZoom: 18 }
    );

    const windLayer = L.tileLayer(
        "/weather-tile/wind_new/{z}/{x}/{y}",
        { opacity: 0.65, maxZoom: 18 }
    );

    temperatureLayer.addTo(weatherMap);

    L.control.layers(null, {
        "🌡️ Temperature": temperatureLayer,
        "🌧️ Rain": rainLayer,
        "☁️ Clouds": cloudsLayer,
        "💨 Wind": windLayer
    }, { collapsed: false }).addTo(weatherMap);

    weatherMarker = L.marker([20.5937, 78.9629])
        .addTo(weatherMap)
        .bindPopup("India");

    setTimeout(() => weatherMap?.invalidateSize(), 200);
}

function updateWeatherMap(data) {
    if (!data?.coord) return;

    const latitude = Number(data.coord.lat);
    const longitude = Number(data.coord.lon);

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

    if (!weatherMap) initializeWeatherMap();
    if (!weatherMap) return;

    const locationName = data.name || "Selected Location";

    weatherMap.setView([latitude, longitude], 10);

    if (weatherMarker) {
        weatherMarker.setLatLng([latitude, longitude]);

        weatherMarker.setPopupContent(
            `<strong>${String(locationName).replace(/[<>&"]/g, "")}</strong><br>
             Latitude: ${latitude.toFixed(3)}<br>
             Longitude: ${longitude.toFixed(3)}`
        );
    } else {
        weatherMarker = L.marker([latitude, longitude])
            .addTo(weatherMap)
            .bindPopup(locationName);
    }

    weatherMarker.openPopup();

    setTimeout(() => weatherMap?.invalidateSize(), 200);
}

// ========================================
// HEALTH & WEATHER TIPS
// ========================================

function updateHealthWeatherTips(data) {
    const container = $("healthTips");
    if (!container || !data?.main) return;

    const temp = safeNumber(data.main.temp);
    const humidityValue = safeNumber(data.main.humidity);
    const weather = data.weather?.[0]?.main?.toLowerCase() || "";

    const tips = [];

    if (temp >= 35) {
        tips.push({
            icon: "🥵",
            title: "High Temperature",
            message: "Stay hydrated, avoid prolonged outdoor activity and seek shade."
        });
    } else if (temp <= 10) {
        tips.push({
            icon: "🧥",
            title: "Cold Weather",
            message: "Wear warm clothing and protect yourself from cold winds."
        });
    } else {
        tips.push({
            icon: "🌤️",
            title: "Comfortable Temperature",
            message: "Enjoy outdoor activities while staying comfortable."
        });
    }

    if (humidityValue >= 70) {
        tips.push({
            icon: "💧",
            title: "High Humidity",
            message: "Stay hydrated and take breaks during physical activity."
        });
    } else if (humidityValue <= 30) {
        tips.push({
            icon: "🚰",
            title: "Low Humidity",
            message: "Drink water regularly and avoid excessive exposure to dry air."
        });
    } else {
        tips.push({
            icon: "💚",
            title: "Humidity Level",
            message: "Maintain your normal hydration routine."
        });
    }

    if (weather.includes("rain") || weather.includes("drizzle")) {
        tips.push({
            icon: "🌧️",
            title: "Rain Precaution",
            message: "Carry an umbrella and be careful on slippery roads."
        });
    } else if (weather.includes("thunderstorm")) {
        tips.push({
            icon: "⛈️",
            title: "Thunderstorm Safety",
            message: "Stay indoors and avoid open areas during thunderstorms."
        });
    } else if (weather.includes("clear")) {
        tips.push({
            icon: "☀️",
            title: "Sun Protection",
            message: "Use sunscreen, wear sunglasses and seek shade when needed."
        });
    } else {
        tips.push({
            icon: "🌿",
            title: "Outdoor Advice",
            message: "Check local weather conditions before outdoor activities."
        });
    }

    renderHealthTips(tips);
}

// ========================================
// AIR QUALITY HEALTH TIPS
// ========================================

function updateHealthTipsFromAQI(aqi) {
    const container = $("healthTips");
    if (!container || !Number.isFinite(aqi)) return;

    let tip;

    if (aqi <= 2) {
        tip = {
            icon: "🌿",
            title: "Good Air Quality",
            message: "Air quality is relatively good. Normal outdoor activities are generally suitable."
        };
    } else if (aqi === 3) {
        tip = {
            icon: "😷",
            title: "Moderate Air Quality",
            message: "Sensitive people should consider reducing prolonged outdoor activity."
        };
    } else if (aqi === 4) {
        tip = {
            icon: "⚠️",
            title: "Poor Air Quality",
            message: "Reduce prolonged outdoor exertion, especially if you are sensitive to pollution."
        };
    } else {
        tip = {
            icon: "🚫",
            title: "Very Poor Air Quality",
            message: "Avoid strenuous outdoor activity and follow local health advisories."
        };
    }

    const existing = container.querySelector('[data-aqi-tip="true"]');
    if (existing) existing.remove();

    const card = document.createElement("div");
    card.className = "health-tip-card";
    card.dataset.aqiTip = "true";

    const icon = document.createElement("span");
    icon.className = "tip-icon";
    icon.textContent = tip.icon;

    const title = document.createElement("h3");
    title.textContent = tip.title;

    const message = document.createElement("p");
    message.textContent = tip.message;

    card.append(icon, title, message);
    container.appendChild(card);
}

// ========================================
// RENDER HEALTH TIPS
// ========================================

function renderHealthTips(tips) {
    const container = $("healthTips");
    if (!container) return;

    container.innerHTML = "";

    tips.forEach((tip) => {
        const card = document.createElement("div");
        card.className = "health-tip-card";

        const icon = document.createElement("span");
        icon.className = "tip-icon";
        icon.textContent = tip.icon;

        const title = document.createElement("h3");
        title.textContent = tip.title;

        const message = document.createElement("p");
        message.textContent = tip.message;

        card.append(icon, title, message);
        container.appendChild(card);
    });
}

// ========================================
// INITIALIZE PAGE FEATURES
// ========================================

document.addEventListener("DOMContentLoaded", () => {
    loadWeatherHistory();
    initializeWeatherMap();

    const lastCity = localStorage.getItem("lastWeatherCity");

    if (lastCity) {
        if (cityInput) {
            cityInput.value = lastCity;
        }

        getWeather(lastCity);
    }
});