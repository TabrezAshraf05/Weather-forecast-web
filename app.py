from flask import Flask, render_template, jsonify, request, redirect, url_for, session, flash
import requests
import time
from bson import ObjectId
from datetime import datetime, timezone

from werkzeug.security import generate_password_hash, check_password_hash
from functools import wraps


from dotenv import load_dotenv
import os


load_dotenv()

API_KEY = os.getenv("OPENWEATHER_API_KEY")

from pymongo import MongoClient

client = MongoClient("mongodb://localhost:27017/")
db = client["weatherDB"]
weather_collection = db["weather_history"]

try:
    client.admin.command("ping")
    print("MongoDB connected successfully!")
except Exception as error:
    print("MongoDB connection failed:", error)

def save_weather_history(data, search_type="city_search"):
    
    try:
        record = {
            "city": data.get("name"),
            "state": data.get("state", ""),
            "country": data.get("country_name", ""),
            "latitude": data.get("searched_lat", data.get("coord", {}).get("lat")),
            "longitude": data.get("searched_lon", data.get("coord", {}).get("lon")),
            "temperature": data.get("main", {}).get("temp"),
            "feels_like": data.get("main", {}).get("feels_like"),
            "humidity": data.get("main", {}).get("humidity"),
            "pressure": data.get("main", {}).get("pressure"),
            "weather": data.get("weather", [{}])[0].get("description"),
            "wind_speed": data.get("wind", {}).get("speed"),
            "search_type": search_type,
            "created_at": datetime.now(timezone.utc)
        }

        weather_collection.insert_one(record)
        print("Weather data saved to MongoDB!")

    except Exception as error:
        print("MongoDB save error:", error)

app = Flask(__name__)

app.secret_key = os.getenv("SECRET_KEY")

API_KEY = os.getenv("OPENWEATHER_API_KEY")

if not API_KEY:
    raise ValueError("OpenWeather API key is missing")
users_collection = db["users"]
def login_required(route_function):
    @wraps(route_function)
    def wrapper(*args, **kwargs):
        if "user_id" not in session:
            return redirect(url_for("signin"))

        return route_function(*args, **kwargs)

    return wrapper


# ==========================================
# SIGN UP
# ==========================================

@app.route("/signup", methods=["GET", "POST"])
def signup():

    if request.method == "POST":
        name = request.form.get("name", "").strip()
        email = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")
        confirm_password = request.form.get("confirm_password", "")

        if not name or not email or not password or not confirm_password:
            flash("Please fill all fields.", "error")
            return redirect(url_for("signup"))

        if password != confirm_password:
            flash("Passwords do not match.", "error")
            return redirect(url_for("signup"))

        if len(password) < 8:
            flash("Password must be at least 8 characters.", "error")
            return redirect(url_for("signup"))

        existing_user = users_collection.find_one({"email": email})

        if existing_user:
            flash("Email is already registered.", "error")
            return redirect(url_for("signup"))

        user = {
            "name": name,
            "email": email,
            "password_hash": generate_password_hash(password),
            "created_at": datetime.now(timezone.utc)
        }

        users_collection.insert_one(user)

        flash("Account created successfully. Please sign in.", "success")
        return redirect(url_for("signin"))

    return render_template("signup.html")


# ==========================================
# SIGN IN
# ==========================================

@app.route("/signin", methods=["GET", "POST"])
def signin():

    if request.method == "POST":
        email = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")

        user = users_collection.find_one({"email": email})

        if not user or not check_password_hash(
            user["password_hash"], password
        ):
            flash("Invalid email or password.", "error")
            return redirect(url_for("signin"))

        session["user_id"] = str(user["_id"])
        session["user_name"] = user["name"]

        return redirect(url_for("home"))

    return render_template("signin.html")


# ==========================================
# LOGOUT
# ==========================================

@app.route("/logout")
def logout():
    session.clear()
    return redirect(url_for("signin"))


# ==========================================
# MY PROFILE
# ==========================================
@app.route("/profile")
@login_required
def profile():
    user = users_collection.find_one(
        {"_id":ObjectId(session["user_id"])},
        {"password_hash": 0}
    )

    if not user:
        session.clear()
        return redirect(url_for("signin"))

    return render_template("profile.html", user=user)




# ==========================================
# NOMINATIM SETTINGS
# ==========================================

NOMINATIM_URL = "https://nominatim.openstreetmap.org"

HEADERS = {
    "User-Agent": "WeatherForecastCollegeProject/1.0"
}


# ==========================================
# SMART API CACHE
# ==========================================

API_CACHE = {}


def cached_get(url, **kwargs):
    """GET helper with a small in-memory cache for weather/geocoding APIs."""

    params = kwargs.get("params") or {}

    if "api.openweathermap.org/data/2.5/weather" in url:
        cache_seconds = 60
    elif "api.openweathermap.org/data/2.5/forecast" in url:
        cache_seconds = 600
    elif "api.openweathermap.org/data/2.5/air_pollution" in url:
        cache_seconds = 600
    elif "nominatim.openstreetmap.org" in url:
        cache_seconds = 3600
    else:
        return requests.get(url, **kwargs)

    # These options change response detail/size, not the selected coordinates.
    # All current Nominatim calls request address details, so they can share cache.
    if "nominatim.openstreetmap.org" in url:
      params = {
    key: value for key, value in params.items()
    if key not in ("namedetails", "addressdetails")
}
    cache_key = (
        url,
        tuple(sorted((str(key), str(value)) for key, value in params.items()))
    )
    now = time.time()
    cached = API_CACHE.get(cache_key)

    if cached is not None:
        saved_time, saved_response = cached
        if now - saved_time < cache_seconds:
            print("CACHE HIT:", url)
            return saved_response
        API_CACHE.pop(cache_key, None)

    response = requests.get(url, **kwargs)

    if response.ok:
        if len(API_CACHE) >= 256:
            API_CACHE.pop(next(iter(API_CACHE)))
        API_CACHE[cache_key] = (now, response)

    return response


# ==========================================
# HOME
# ==========================================

@app.route("/")
def home():
    return render_template("index.html")

@app.route("/weather-tile/<layer>/<int:z>/<int:x>/<int:y>")
def weather_tile(layer, z, x, y):
    allowed_layers = ["temp_new", "precipitation_new", "clouds_new", "wind_new"]

    if layer not in allowed_layers:
        return "Invalid weather layer", 400

    api_key = os.getenv("OPENWEATHER_API_KEY")

    tile_url = (
        f"https://tile.openweathermap.org/map/"
        f"{layer}/{z}/{x}/{y}.png?appid={api_key}"
    )

    response = requests.get(tile_url, timeout=15)

    return (
        response.content,
        response.status_code,
        {"Content-Type": response.headers.get("Content-Type", "image/png")}
    )
    
   # ==========================================
# 3 PAGE NAVIGATION
# ==========================================

@app.route("/forecast-page")
def forecast_page():
    return render_template("forecast.html")


@app.route("/weather-details")
def weather_details():
    return render_template("details.html")


# ==========================================
# SEARCH CITY / TOWN / VILLAGE
# ==========================================

@app.route("/weather/<path:city>")
def weather(city):

    try:

        city = city.strip()

        print("\n==============================")
        print("SEARCH:", city)
        print("==============================")


        # ======================================
        # STEP 1 - SEARCH LOCATION
        # ======================================

        geo_url = f"{NOMINATIM_URL}/search"

        geo_params = {
            "q": city,
            "format": "jsonv2",
            "addressdetails": 1,
            "namedetails": 1,
            "limit": 10,
            "countrycodes": "in",
            "accept-language": "en"
        }

        geo_response = cached_get(
            geo_url,
            params=geo_params,
            headers=HEADERS,
            timeout=15
        )

        print(
            "NOMINATIM STATUS:",
            geo_response.status_code
        )


        if geo_response.status_code != 200:

            return jsonify({
                "error": "Location search failed"
            }), 500


        locations = geo_response.json()


        if not locations:

            return jsonify({
                "error": f"Location '{city}' not found"
            }), 404


        # ======================================
        # STEP 2 - FIND BEST LOCATION
        # ======================================

        selected = locations[0]

        latitude = float(
            selected["lat"]
        )

        longitude = float(
            selected["lon"]
        )

        address = selected.get(
            "address",
            {}
        )


        # ======================================
        # LOCATION NAME
        # ======================================

        location_name = (
            address.get("village")
            or address.get("town")
            or address.get("city")
            or address.get("municipality")
            or address.get("hamlet")
            or address.get("suburb")
            or selected.get("name")
            or city
        )


        # ======================================
        # STATE
        # ======================================

        state = (
            address.get("state")
            or address.get("state_district")
            or ""
        )


        # ======================================
        # COUNTRY
        # ======================================

        country = address.get(
            "country",
            ""
        )


        # ======================================
        # POSTCODE
        # ======================================

        postcode = address.get(
            "postcode",
            ""
        )


        print("LOCATION:", location_name)
        print("STATE:", state)
        print("COUNTRY:", country)
        print("LAT:", latitude)
        print("LON:", longitude)


        # ======================================
        # STEP 3 - GET CURRENT WEATHER
        # ======================================

        weather_url = (
            "https://api.openweathermap.org/data/2.5/weather"
        )

        weather_params = {
            "lat": latitude,
            "lon": longitude,
            "appid": API_KEY,
            "units": "metric"
        }


        response = cached_get(
            weather_url,
            params=weather_params,
            timeout=15
        )


        print(
            "OPENWEATHER STATUS:",
            response.status_code
        )


        if response.status_code != 200:

            print(
                "OPENWEATHER RESPONSE:",
                response.text
            )

            return jsonify({
                "error": "Weather data not available"
            }), response.status_code


        data = response.json()


        # ======================================
        # STEP 4 - MIN / MAX TEMPERATURE
        # ======================================

        data["min_temperature"] = round(
            data.get("main", {}).get("temp_min", 0)
        )

        data["max_temperature"] = round(
            data.get("main", {}).get("temp_max", 0)
        )


        # ======================================
        # REPLACE WEATHER STATION NAME
        # ======================================

        data["name"] = location_name

        data["state"] = state

        data["country_name"] = country

        data["postcode"] = postcode

     
        data["searched_lat"] = latitude
        data["searched_lon"] = longitude

        save_weather_history(data, "city_search")

        return jsonify(data)


    except requests.RequestException as error:

        print(
            "REQUEST ERROR:",
            error
        )

        return jsonify({
            "error": "Unable to connect to weather server"
        }), 500


    except (KeyError, ValueError, TypeError) as error:

        print(
            "DATA ERROR:",
            error
        )

        return jsonify({
            "error": "Invalid weather data received"
        }), 500
        
   

# ==========================================
# CURRENT LOCATION
# ==========================================

@app.route("/weather/location/<lat>/<lon>")
def weather_location(lat, lon):

    try:

        latitude = float(lat)

        longitude = float(lon)


        # ======================================
        # GET WEATHER
        # ======================================

        weather_url = (
            "https://api.openweathermap.org/data/2.5/weather"
        )

        weather_params = {
            "lat": latitude,
            "lon": longitude,
            "appid": API_KEY,
            "units": "metric"
        }


        weather_response = cached_get(
            weather_url,
            params=weather_params,
            timeout=15
        )


        if weather_response.status_code != 200:

            return jsonify({
                "error": "Weather not found"
            }), weather_response.status_code


        data = weather_response.json()


        # ======================================
        # STEP 4 - MIN / MAX TEMPERATURE
        # ======================================

        data["min_temperature"] = round(
            data.get("main", {}).get("temp_min", 0)
        )

        data["max_temperature"] = round(
            data.get("main", {}).get("temp_max", 0)
        )


        # ======================================
        # REVERSE GEOCODING
        # ======================================

        reverse_url = (
            f"{NOMINATIM_URL}/reverse"
        )


        reverse_params = {

            "lat": latitude,

            "lon": longitude,

            "format": "jsonv2",

            "addressdetails": 1,

            "zoom": 18,

            "accept-language": "en"

        }


        reverse_response = cached_get(

            reverse_url,

            params=reverse_params,

            headers=HEADERS,

            timeout=3

        )


        if reverse_response.status_code == 200:

            location = reverse_response.json()


            address = location.get(
                "address",
                {}
            )


            # ======================================
            # LOCATION NAME
            # ======================================

            location_name = (

                address.get("village")

                or address.get("town")

                or address.get("city")

                or address.get("municipality")

                or address.get("suburb")

                or address.get("hamlet")

                or location.get("name")

                or data.get("name")

                or "Current Location"

            )


            # ======================================
            # STATE
            # ======================================

            state = (

                address.get("state")

                or address.get("state_district")

                or ""

            )


            # ======================================
            # COUNTRY
            # ======================================

            country = address.get(
                "country",
                ""
            )


            # ======================================
            # POSTCODE
            # ======================================

            postcode = address.get(
                "postcode",
                ""
            )


            data["name"] = location_name

            data["state"] = state

            data["country_name"] = country

            data["postcode"] = postcode


        else:

            data["name"] = data.get(
                "name",
                "Current Location"
            )


        # ======================================
        # STORE GPS
        # ======================================

        data["searched_lat"] = latitude
        data["searched_lon"] = longitude

        save_weather_history(data, "current_location")

        return jsonify(data)
    
    except(
        requests.RequestException,
        ValueError,
        TypeError
    ) as error:

        print(
            "LOCATION ERROR:",
            error
        )

        return jsonify({
            "error": "Unable to get current location"
        }), 500


# ==========================================
# 5 DAY FORECAST
# ==========================================

@app.route("/forecast/<path:city>")
def forecast(city):

    try:

        city = city.strip()


        print("\n==============================")
        print("FORECAST SEARCH:", city)
        print("==============================")


        # ======================================
        # STEP 1 - FIND LOCATION
        # ======================================

        geo_url = f"{NOMINATIM_URL}/search"


        geo_params = {

            "q": city,

            "format": "jsonv2",

            "addressdetails": 1,

            "namedetails": 1,

            "limit": 1,

            "countrycodes": "in",

            "accept-language": "en"

        }


        geo_response = cached_get(

            geo_url,

            params=geo_params,

            headers=HEADERS,

            timeout=15

        )


        if geo_response.status_code != 200:

            return jsonify({
                "error": "Location search failed"
            }), 500


        locations = geo_response.json()


        if not locations:

            return jsonify({

                "error":
                    f"Location '{city}' not found"

            }), 404


        # ======================================
        # STEP 2 - GET COORDINATES
        # ======================================

        selected = locations[0]


        latitude = float(
            selected["lat"]
        )


        longitude = float(
            selected["lon"]
        )


        # ======================================
        # STEP 3 - OPENWEATHER FORECAST
        # ======================================

        forecast_url = (
            "https://api.openweathermap.org/data/2.5/forecast"
        )


        forecast_params = {

            "lat": latitude,

            "lon": longitude,

            "appid": API_KEY,

            "units": "metric"

        }


        forecast_response = cached_get(

            forecast_url,

            params=forecast_params,

            timeout=15

        )


        print(
            "FORECAST STATUS:",
            forecast_response.status_code
        )


        if forecast_response.status_code != 200:

            print(
                "FORECAST RESPONSE:",
                forecast_response.text
            )

            return jsonify({

                "error":
                    "Forecast data not available"

            }), forecast_response.status_code


        raw_data = forecast_response.json()


        # ======================================
        # STEP 4 - FORMAT FORECAST DATA
        # ======================================

        forecast_data = []


        for item in raw_data.get("list", []):

            forecast_data.append({

                "datetime":
                    item.get("dt_txt", ""),

                "temperature":
                    item.get("main", {}).get("temp", 0),

                "feels_like":
                    item.get("main", {}).get("feels_like", 0),

                "humidity":
                    item.get("main", {}).get("humidity", 0),

                "pressure":
                    item.get("main", {}).get("pressure", 0),

                "wind_speed":
                    item.get("wind", {}).get("speed", 0),

                "description":
                    item.get("weather", [{}])[0].get(
                        "description",
                        ""
                    ),

                "icon":
                    item.get("weather", [{}])[0].get(
                        "icon",
                        ""
                    )

            })


        # ======================================
        # FINAL RESPONSE
        # ======================================

        return jsonify({

            "city": city,

            "latitude": latitude,

            "longitude": longitude,

            "forecast": forecast_data

        })


    except requests.RequestException as error:

        print(
            "FORECAST ERROR:",
            error
        )

        return jsonify({

            "error":
                "Unable to connect to weather server"

        }), 500


    except (KeyError, ValueError, TypeError) as error:

        print(
            "FORECAST DATA ERROR:",
            error
        )

        return jsonify({

            "error":
                "Invalid forecast data received"

        }), 500


# ==========================================
# HOURLY FORECAST
# ==========================================

@app.route("/hourly/<path:city>")
def hourly_forecast(city):

    try:

        city = city.strip()


        # ======================================
        # FIND LOCATION
        # ======================================

        geo_url = f"{NOMINATIM_URL}/search"


        geo_params = {

            "q": city,

            "format": "jsonv2",

            "addressdetails": 1,

            "limit": 1,

            "countrycodes": "in",

            "accept-language": "en"

        }


        geo_response = cached_get(

            geo_url,

            params=geo_params,

            headers=HEADERS,

            timeout=15

        )


        if geo_response.status_code != 200:

            return jsonify({

                "error":
                    "Location search failed"

            }), 500


        locations = geo_response.json()


        if not locations:

            return jsonify({

                "error":
                    f"Location '{city}' not found"

            }), 404


        selected = locations[0]


        latitude = float(
            selected["lat"]
        )


        longitude = float(
            selected["lon"]
        )


        # ======================================
        # GET HOURLY FORECAST
        # ======================================

        forecast_url = (
            "https://api.openweathermap.org/data/2.5/forecast"
        )


        forecast_params = {

            "lat": latitude,

            "lon": longitude,

            "appid": API_KEY,

            "units": "metric"

        }


        response = cached_get(

            forecast_url,

            params=forecast_params,

            timeout=15

        )


        if response.status_code != 200:

            return jsonify({

                "error":
                    "Hourly forecast not available"

            }), response.status_code


        data = response.json()


        hourly = []


        # ======================================
        # GET FIRST 8 FORECAST PERIODS
        # ======================================

        for item in data.get("list", [])[:8]:

            hourly.append({

                "time":
                    item.get("dt_txt", ""),

                "temperature":
                    round(
                        item.get(
                            "main",
                            {}
                        ).get(
                            "temp",
                            0
                        )
                    ),

                "feels_like":
                    round(
                        item.get(
                            "main",
                            {}
                        ).get(
                            "feels_like",
                            0
                        )
                    ),

                "humidity":
                    item.get(
                        "main",
                        {}
                    ).get(
                        "humidity",
                        0
                    ),

                "wind":
                    round(
                        item.get(
                            "wind",
                            {}
                        ).get(
                            "speed",
                            0
                        ) * 3.6
                    ),

                "description":
                    item.get(
                        "weather",
                        [{}]
                    )[0].get(
                        "description",
                        ""
                    ),

                "icon":
                    item.get(
                        "weather",
                        [{}]
                    )[0].get(
                        "icon",
                        ""
                    )

            })


        # ======================================
        # RESPONSE
        # ======================================

        return jsonify({

            "city": city,

            "latitude": latitude,

            "longitude": longitude,

            "hourly": hourly

        })


    except requests.RequestException as error:

        print(
            "HOURLY ERROR:",
            error
        )

        return jsonify({

            "error":
                "Unable to get hourly forecast"

        }), 500


    except (KeyError, ValueError, TypeError) as error:

        print(
            "HOURLY DATA ERROR:",
            error
        )

        return jsonify({

            "error":
                "Invalid hourly forecast data"

        }), 500




# ==========================================
# AIR QUALITY INDEX (AQI)
# ==========================================

@app.route("/air-quality/<path:city>")
def air_quality(city):
    """Return OpenWeather AQI and major pollutant readings for a city."""

    try:
        city = city.strip()

        # Reuse the same cached Nominatim city lookup as weather routes.
        geo_url = f"{NOMINATIM_URL}/search"
        geo_params = {
            "q": city,
            "format": "jsonv2",
            "addressdetails": 1,
            "namedetails": 1,
            "limit": 10,
            "countrycodes": "in",
            "accept-language": "en"
        }

        geo_response = cached_get(
            geo_url,
            params=geo_params,
            headers=HEADERS,
            timeout=15
        )

        if geo_response.status_code != 200:
            return jsonify({"error": "Location search failed"}), 502

        locations = geo_response.json()
        if not locations:
            return jsonify({"error": f"Location '{city}' not found"}), 404

        selected = locations[0]
        latitude = float(selected["lat"])
        longitude = float(selected["lon"])

        # OpenWeather Air Pollution API (AQI scale: 1 to 5).
        aqi_url = "https://api.openweathermap.org/data/2.5/air_pollution"
        aqi_params = {
            "lat": latitude,
            "lon": longitude,
            "appid": API_KEY
        }

        aqi_response = cached_get(
            aqi_url,
            params=aqi_params,
            timeout=15
        )

        if aqi_response.status_code != 200:
            print("AIR QUALITY STATUS:", aqi_response.status_code)
            return jsonify({"error": "Air quality data not available"}), aqi_response.status_code

        payload = aqi_response.json()
        entries = payload.get("list", [])

        if not entries:
            return jsonify({"error": "Air quality data is empty"}), 502

        item = entries[0]
        components = item.get("components", {})
        aqi_value = item.get("main", {}).get("aqi")

        aqi_labels = {
            1: "Good",
            2: "Fair",
            3: "Moderate",
            4: "Poor",
            5: "Very Poor"
        }

        return jsonify({
            "city": city,
            "latitude": latitude,
            "longitude": longitude,
            "aqi": aqi_value,
            "aqi_label": aqi_labels.get(aqi_value, "Unknown"),
            "components": {
                "co": components.get("co"),
                "no": components.get("no"),
                "no2": components.get("no2"),
                "o3": components.get("o3"),
                "so2": components.get("so2"),
                "pm2_5": components.get("pm2_5"),
                "pm10": components.get("pm10"),
                "nh3": components.get("nh3")
            },
            "data_time": item.get("dt")
        })

    except requests.RequestException as error:
        print("AIR QUALITY ERROR:", error)
        return jsonify({"error": "Unable to connect to air quality server"}), 502

    except (KeyError, ValueError, TypeError) as error:
        print("AIR QUALITY DATA ERROR:", error)
        return jsonify({"error": "Invalid air quality data received"}), 500
    
    
    
   # ==========================================
   # WEATHER SEARCH HISTORY
   # ==========================================

@app.route("/weather-history", methods=["GET"])
def weather_history():
    try:
        records = list(
            weather_collection.find(
                {},
                {"_id": 0}
            ).sort("created_at", -1).limit(10)
        )

        for record in records:
            if record.get("created_at"):
                record["created_at"] = record["created_at"].isoformat()

        return jsonify({
            "success": True,
            "total": len(records),
            "history": records
        })

    except Exception as error:
        print("HISTORY ERROR:", error)
        return jsonify({
            "success": False,
            "error": str(error)
        }), 500


# ==========================================
# RUN APPLICATION
# ==========================================

if __name__ == "__main__":

    app.run(

        debug=True,

        host="127.0.0.1",

        port=5000

    )
    
   