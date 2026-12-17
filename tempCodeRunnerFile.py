
from flask import Flask, render_template, jsonify
import requests

app = Flask(__name__)

# OpenWeather API Key
API_KEY = "YOUR_API_KEY"


@app.route("/")
def home():
    return render_template("index.html")


# Weather by City Name
@app.route("/weather/<city>")
def weather(city):

    url = (
        "https://api.openweathermap.org/data/2.5/weather"
        f"?q={city}&appid={API_KEY}&units=metric"
    )

    response = requests.get(url)

    if response.status_code != 200:
        return jsonify({
            "error": "City not found"
        }), response.status_code

    data = response.json()

    return jsonify(data)


# Weather by Current Location
@app.route("/weather/location/<lat>/<lon>")
def weather_location(lat, lon):

    url = (
        "https://api.openweathermap.org/data/2.5/weather"
        f"?lat={lat}&lon={lon}&appid={API_KEY}&units=metric"
    )

    response = requests.get(url)

    if response.status_code != 200:
        return jsonify({
            "error": "Unable to fetch location weather"
        }), response.status_code

    data = response.json()

    return jsonify(data)


if __name__ == "__main__":
    app.run(debug=True)
