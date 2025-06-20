from flask import Flask, render_template, request, redirect, url_for
import pandas as pd
import os
import json
from datetime import datetime
import requests

app = Flask(__name__)

FILE = "resto_log.xlsx"
SALDO_FILE = "saldo_kumulatif.json"
API_KEY = os.getenv("API_KEY", "7dae47d771c239e107a9f7aa9b")

if not os.path.exists(FILE):
    df = pd.DataFrame(columns=["Tanggal", "Tipe", "Deskripsi", "Mata Uang", "Jumlah"])
    df.to_excel(FILE, index=False)

if not os.path.exists(SALDO_FILE):
    with open(SALDO_FILE, "w") as f:
        json.dump({"saldo": 0}, f)

def load_saldo():
    with open(SALDO_FILE, "r") as f:
        return json.load(f)["saldo"]

def simpan_saldo(nilai_baru):
    with open(SALDO_FILE, "w") as f:
        json.dump({"saldo": nilai_baru}, f)

def get_kurs_online():
    try:
        url = f"https://v6.exchangerate-api.com/v6/{API_KEY}/latest/USD"
        res = requests.get(url)
        data = res.json()
        usd_to_idr = data["conversion_rates"]["IDR"]
        usd_to_khr = data["conversion_rates"]["KHR"]
        khr_to_idr = usd_to_idr / usd_to_khr
        return round(usd_to_idr, 2), round(khr_to_idr, 2)
    except:
        return 16000, 3.8

@app.route("/", methods=["GET", "POST"])
def index():
    df = pd.read_excel(FILE)
    today = datetime.now().strftime("%Y-%m-%d")
    df_today = df[df["Tanggal"] == today]
    saldo = load_saldo()
    usd_idr, khr_idr = get_kurs_online()

    total_idr = 0
    omset_data = {}

    for mata_uang in ["USD", "IDR", "KHR"]:
        pemasukan = df_today[(df_today["Tipe"] == "Pemasukan") & (df_today["Mata Uang"] == mata_uang)]["Jumlah"].sum() or 0
        pengeluaran = df_today[(df_today["Tipe"] == "Pengeluaran") & (df_today["Mata Uang"] == mata_uang)]["Jumlah"].sum() or 0
        omset = pemasukan - pengeluaran

        if mata_uang == "USD":
            total_idr += omset * usd_idr
        elif mata_uang == "KHR":
            total_idr += omset * khr_idr
        else:
            total_idr += omset

        omset_data[mata_uang] = {
            "pemasukan": pemasukan,
            "pengeluaran": pengeluaran,
            "omset": omset
        }

    if request.method == "POST" and "tipe" in request.form:
        tipe = request.form["tipe"]
        deskripsi = request.form["deskripsi"]
        mata_uang = request.form["mata_uang"]
        jumlah = float(request.form["jumlah"])

        df_baru = pd.DataFrame([{
            "Tanggal": today,
            "Tipe": tipe,
            "Deskripsi": deskripsi,
            "Mata Uang": mata_uang,
            "Jumlah": jumlah
        }])

        df = pd.concat([df, df_baru], ignore_index=True)
        df.to_excel(FILE, index=False)

        if mata_uang == "USD":
            jumlah_idr = jumlah * usd_idr
        elif mata_uang == "KHR":
            jumlah_idr = jumlah * khr_idr
        else:
            jumlah_idr = jumlah

        if tipe == "Pemasukan":
            saldo += jumlah_idr
        else:
            saldo -= jumlah_idr
        simpan_saldo(saldo)

        return redirect(url_for("index"))

    return render_template("index.html", df_today=df_today.to_dict(orient="records"),
                           omset_data=omset_data, total_idr=total_idr, saldo=saldo)

@app.route("/reset_saldo", methods=["POST"])
def reset_saldo():
    simpan_saldo(0)
    return redirect(url_for("index"))

@app.route("/tabel")
def tabel():
    df = pd.read_excel(FILE)
    today = datetime.now().strftime("%Y-%m-%d")
    df_today = df[df["Tanggal"] == today]
    return render_template("tabel.html", df_today=df_today.to_dict(orient="records"))

@app.route("/histori")
def histori():
    df = pd.read_excel(FILE)
    return render_template("histori.html", df_all=df.to_dict(orient="records"))

@app.route("/hapus/<int:index>", methods=["POST"])
def hapus(index):
    df = pd.read_excel(FILE)
    df.drop(index, inplace=True)
    df.to_excel(FILE, index=False)
    return redirect(url_for("tabel"))

if __name__ == "__main__":
    app.run(debug=True, host="0.0.0.0")