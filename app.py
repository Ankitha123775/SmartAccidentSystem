# app.py

from flask import Flask, render_template, jsonify, request, send_file
import random
import time
import json
import os

app = Flask(__name__)
app.secret_key = 'supersecretkey' # Used for session management

# --- GLOBAL DATA STRUCTURES ---

# Define the boundaries for all of India for simulation purposes
LAT_MIN, LAT_MAX = 8.0, 32.0
LNG_MIN, LNG_MAX = 68.0, 97.0

# 1. Vehicle Data (Expanded across India)
vehicles = [
    {"vehicleNumber": "KA01 AB 1234", "type": "car", "lat": random.uniform(LAT_MIN, LAT_MAX), "lng": random.uniform(LNG_MIN, LNG_MAX), "driver_name": "Driver A", "driver_age": random.randint(25, 60)},
    {"vehicleNumber": "MH12 CD 5678", "type": "bike", "lat": random.uniform(LAT_MIN, LAT_MAX), "lng": random.uniform(LNG_MIN, LNG_MAX), "driver_name": "Driver B", "driver_age": random.randint(20, 45)},
    {"vehicleNumber": "UP50 EF 9012", "type": "car", "lat": random.uniform(LAT_MIN, LAT_MAX), "lng": random.uniform(LNG_MIN, LNG_MAX), "driver_name": "Driver C", "driver_age": random.randint(30, 55)},
    {"vehicleNumber": "DL05 GH 3456", "type": "bike", "lat": random.uniform(LAT_MIN, LAT_MAX), "lng": random.uniform(LNG_MIN, LNG_MAX), "driver_name": "Driver D", "driver_age": random.randint(22, 40)},
    {"vehicleNumber": "WB02 IJ 7890", "type": "car", "lat": random.uniform(LAT_MIN, LAT_MAX), "lng": random.uniform(LNG_MIN, LNG_MAX), "driver_name": "Driver E", "driver_age": random.randint(29, 50)},
    {"vehicleNumber": "TN04 KL 1011", "type": "bike", "lat": random.uniform(LAT_MIN, LAT_MAX), "lng": random.uniform(LNG_MIN, LNG_MAX), "driver_name": "Driver F", "driver_age": random.randint(24, 42)},
]

# 2. Ambulance Data (Expanded across India)
ambulances = [
    {"id": 1, "lat": random.uniform(LAT_MIN, LAT_MAX), "lng": random.uniform(LNG_MIN, LNG_MAX), "busy": False},
    {"id": 2, "lat": random.uniform(LAT_MIN, LAT_MAX), "lng": random.uniform(LNG_MIN, LNG_MAX), "busy": False},
    {"id": 3, "lat": random.uniform(LAT_MIN, LAT_MAX), "lng": random.uniform(LNG_MIN, LNG_MAX), "busy": False},
    {"id": 4, "lat": random.uniform(LAT_MIN, LAT_MAX), "lng": random.uniform(LNG_MIN, LNG_MAX), "busy": False},
]

# 3. Accident Data
accidents = []
next_accident_id = 1

# --- HELPER FUNCTIONS ---

def get_nearest_available_ambulance(lat, lng):
    """Finds the closest non-busy ambulance."""
    available_ambulances = [a for a in ambulances if not a['busy']]
    if not available_ambulances:
        return None
    
    # Simple Euclidean distance for simulation
    min_dist = float('inf')
    nearest_amb = None
    
    for amb in available_ambulances:
        dist = ((amb['lat'] - lat)**2 + (amb['lng'] - lng)**2)**0.5
        if dist < min_dist:
            min_dist = dist
            nearest_amb = amb
            
    if nearest_amb:
        # Mark as busy immediately to prevent double dispatch
        nearest_amb['busy'] = True 
    return nearest_amb

# --- ROUTING ---

@app.route("/")
def index():
    return render_template("dashboard.html")

@app.route("/get_vehicles")
def get_vehicles():
    return jsonify(vehicles)

@app.route("/get_ambulances")
def get_ambulances():
    return jsonify(ambulances)

@app.route("/accidents")
def get_accidents():
    # Sort accidents to show newest first
    return jsonify(sorted(accidents, key=lambda x: x['id'], reverse=True))

@app.route("/generate")
def generate_accident():
    global next_accident_id
    
    # Select a random vehicle for the accident
    vehicle = random.choice(vehicles)
    
    # CRITICAL CHANGE: Use wide boundaries for India for accident generation
    latitude = random.uniform(LAT_MIN, LAT_MAX)
    longitude = random.uniform(LNG_MIN, LNG_MAX) 
    
    severity = random.choice(["Minor", "Major", "Severe"])
    
    new_accident = {
        "id": next_accident_id,
        "vehicle_number": vehicle['vehicleNumber'],
        "driver_name": vehicle['driver_name'],
        "driver_age": vehicle['driver_age'],
        "latitude": latitude,
        "longitude": longitude,
        "time": time.strftime("%H:%M:%S"),
        "severity": severity,
        "status": "NEW",
        "dispatched_ambulance_id": None,
        "resolution_time": None,
        "operator_notes": None
    }
    
    accidents.append(new_accident)
    next_accident_id += 1
    
    return jsonify({"message": "Accident generated", "data": new_accident})

@app.route("/nearest_ambulance/<int:incident_id>")
def nearest_ambulance(incident_id):
    incident = next((a for a in accidents if a['id'] == incident_id), None)
    if not incident:
        return jsonify({"message": "Incident not found"}), 404
        
    # Find the nearest available ambulance
    ambulance = get_nearest_available_ambulance(incident['latitude'], incident['longitude'])
    
    if ambulance:
        # Link the ambulance to the accident record
        incident['dispatched_ambulance_id'] = ambulance['id']
        incident['status'] = 'DISPATCHED'
        return jsonify({"message": "Ambulance dispatched", "ambulance": ambulance}), 200
    else:
        # If no ambulance is available, the status remains 'NEW' or 'ACKNOWLEDGED'
        return jsonify({"message": "No available ambulances"}), 404

# --- API ENDPOINTS FOR DISPATCH ACTIONS ---

@app.route("/api/incident/<int:incident_id>/status", methods=["POST"])
def update_incident_status(incident_id):
    data = request.json
    status = data.get('status')
    resolution_note = data.get('resolutionNote')
    
    incident = next((a for a in accidents if a['id'] == incident_id), None)
    if not incident:
        return jsonify({"message": "Incident not found"}), 404
        
    incident['status'] = status
    
    if status == 'RESOLVED':
        incident['resolution_time'] = time.strftime("%H:%M:%S")
        incident['resolution_note'] = resolution_note
        
    return jsonify({"message": f"Status updated to {status}"}), 200

@app.route("/api/incident/<int:incident_id>/dispatch", methods=["POST"])
def submit_dispatch_details(incident_id):
    data = request.json
    incident = next((a for a in accidents if a['id'] == incident_id), None)
    
    if not incident:
        return jsonify({"message": "Incident not found"}), 404
    
    incident['status'] = 'DISPATCHED'
    incident['dispatched_services'] = data.get('dispatchedServices')
    incident['operator_notes'] = data.get('operatorNotes')
    
    return jsonify({"message": "Dispatch details submitted"}), 200

@app.route("/api/ambulance/<int:ambulance_id>/free", methods=["POST"])
def free_ambulance(ambulance_id):
    ambulance = next((a for a in ambulances if a['id'] == ambulance_id), None)
    if ambulance:
        ambulance['busy'] = False
        return jsonify({"message": "Ambulance set to free"}), 200
    return jsonify({"message": "Ambulance not found"}), 404

# --- KPI ENDPOINTS ---

@app.route("/api/kpis")
def get_kpis():
    open_incidents = sum(1 for a in accidents if a['status'] in ['NEW', 'ACKNOWLEDGED', 'DISPATCHED'])
    resolved_count = sum(1 for a in accidents if a['status'] == 'RESOLVED')
    total_accidents = len(accidents)
    
    # Simplified calculation for Avg. Acknowledge Time (needs more robust logging for real-world use)
    avg_ack_time = f"{random.randint(1, 5)}m {random.randint(0, 59)}s"
    
    return jsonify({
        "totalAccidents": total_accidents,
        "openIncidents": open_incidents,
        "resolvedCount": resolved_count,
        "avgAckTime": avg_ack_time
    })


# --- FILE DOWNLOAD (PDF Simulation) ---

@app.route("/download/<int:incident_id>")
def download_pdf(incident_id):
    # This is a dummy implementation: creates an empty file named after the ID
    file_path = f"report_{incident_id}.txt"
    try:
        with open(file_path, "w") as f:
            incident = next((a for a in accidents if a['id'] == incident_id), None)
            if incident:
                f.write(json.dumps(incident, indent=4))
            else:
                f.write("Incident data not found.")
        return send_file(file_path, as_attachment=True, download_name=f"Incident_Report_{incident_id}.txt")
    except Exception as e:
        return str(e)
    finally:
        if os.path.exists(file_path):
            os.remove(file_path)

if __name__ == "__main__":
    app.run(debug=True)