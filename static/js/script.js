// script.js 

// Global variables
let currentDispatchIncidentId = null;
let vehiclesArr=[], ambulancesArr=[];
let accidentMarkers = []; 
let allAccidentsData = []; 
let map, carIcon, bikeIcon, accidentIcon, ambulanceIcon, busyAmbIcon, arrivedAccIcon;

// --- Voice and Initial Setup ---
let miraVoice = null;
let voicesLoaded = false;

function loadMiraVoice() {
    if (voicesLoaded) return;

    const voices = speechSynthesis.getVoices();
    // Try to find a high-quality English (US) female voice
    miraVoice = voices.find(v => 
        v.lang.startsWith('en-US') && (v.name.includes('Google US English') || v.name.includes('Zira') || v.name.includes('Samantha'))
    );
    
    // Fallback: use the first available English (US) voice
    if (!miraVoice) {
        miraVoice = voices.find(v => v.lang.startsWith('en-US'));
    }
    
    voicesLoaded = true;
}

// Ensure voices are loaded, as they are often asynchronous
speechSynthesis.onvoiceschanged = loadMiraVoice;


// ---------------- Speech Function (Mira) ----------------
function miraSpeak(text) {
    if ('speechSynthesis' in window) {
        if (!miraVoice && !voicesLoaded) {
            loadMiraVoice();
        }
        
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = "en-US";
        utter.voice = miraVoice; // Set the selected voice
        utter.pitch = 1.1;
        utter.rate = 1;

        // Use a small delay (100ms) for reliability
        setTimeout(() => {
            speechSynthesis.speak(utter);
        }, 100); 
    } else {
        console.error("Speech Synthesis not supported in this browser.");
    }
}

// ---------------- Modal Management ----------------
function openDispatchModal(incidentId, severity, lat, lng) {
    currentDispatchIncidentId = incidentId;
    document.getElementById('incidentIdDisplay').textContent = incidentId;
    document.getElementById('severityDisplay').textContent = severity;
    document.getElementById('locationDisplay').textContent = `Lat: ${lat.toFixed(4)}, Lng: ${lng.toFixed(4)}`;
    document.getElementById('dispatchModal').style.display = 'block';
}

function closeDispatchModal() {
    document.getElementById('dispatchModal').style.display = 'none';
    document.getElementById('dispatchNotes').value = '';
    document.getElementById('dispatchAmbulance').checked = true; 
    document.getElementById('dispatchPolice').checked = false;
    document.getElementById('dispatchTowing').checked = false;
    currentDispatchIncidentId = null;
}

// ---------------- Status Action Functions ----------------
async function acknowledgeIncident(incidentId) {
    const res = await fetch(`/api/incident/${incidentId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'ACKNOWLEDGED' })
    });
    if (res.ok) {
        miraSpeak(`Incident ${incidentId} acknowledged.`); 
        fetchReports(); 
    }
}

async function submitDispatch() {
    if (!currentDispatchIncidentId) return;

    const selectedServices = [];
    if (document.getElementById('dispatchAmbulance').checked) selectedServices.push('Ambulance');
    if (document.getElementById('dispatchPolice').checked) selectedServices.push('Police');
    if (document.getElementById('dispatchTowing').checked) selectedServices.push('Towing');
    const notes = document.getElementById('dispatchNotes').value;

    const res = await fetch(`/api/incident/${currentDispatchIncidentId}/dispatch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
            dispatchedServices: selectedServices, 
            operatorNotes: notes 
        })
    });
    
    if (res.ok) {
        miraSpeak(`Services dispatched for Incident ${currentDispatchIncidentId}.`); 
        closeDispatchModal();
        fetchReports();
    } else {
        alert('Failed to dispatch services.');
    }
}

async function resolveIncident(incidentId) {
    const acc = allAccidentsData.find(a => a.id === incidentId);
    if (!acc) return; 

    const resolutionNote = prompt("Enter a brief resolution note to close incident:");
    
    if (resolutionNote) {
        const res = await fetch(`/api/incident/${incidentId}/status`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                status: 'RESOLVED',
                resolutionNote: resolutionNote
            })
        });
        
        if (res.ok) {
            if (acc.dispatched_ambulance_id !== null) {
                await fetch(`/api/ambulance/${acc.dispatched_ambulance_id}/free`, {
                    method: 'POST'
                });
            }

            miraSpeak(`Incident ${incidentId} resolved and closed. System operational.`); 
            removeAccidentMarker(incidentId); 
            freeAmbulanceUI(incidentId); 

            fetchReports();
        } else {
            alert('Failed to resolve incident.');
        }
    }
}

// ---------------- Resource Management & KPIs ----------------

function removeAccidentMarker(incidentId) {
    const index = accidentMarkers.findIndex(m => m.id === incidentId);
    if (index !== -1) {
        map.removeLayer(accidentMarkers[index].marker);
        accidentMarkers.splice(index, 1);
    }
}

function freeAmbulanceUI(incidentId) {
    const acc = allAccidentsData.find(a => a.id === incidentId);
    if (!acc || acc.dispatched_ambulance_id === null) return;

    const ambMarker = ambulancesArr.find(a => a.options.alt == acc.dispatched_ambulance_id);
    if (ambMarker) {
        ambMarker.setIcon(ambulanceIcon); 
    }
}

async function fetchKPIs() {
    const res = await fetch("/api/kpis");
    const data = await res.json();
    const kpiContainer = document.getElementById("kpiCards");
    kpiContainer.innerHTML = ''; 

    const kpis = [
        { title: "Total Accidents", value: data.totalAccidents, icon: "🔥", color: "primary", bg: "bg-light" },
        { title: "Open Emergencies", value: data.openIncidents, icon: "🚨", color: "danger", bg: "bg-light" },
        { title: "Avg. Ack. Time", value: data.avgAckTime, icon: "⏱️", color: "warning", bg: "bg-light" },
        { title: "Resolved Incidents", value: data.resolvedCount, icon: "✅", color: "success", bg: "bg-light" },
    ];

    kpis.forEach(kpi => {
        kpiContainer.insertAdjacentHTML('beforeend', `
            <div class="col-lg-3 col-md-6 mb-3">
                <div class="card kpi-card shadow-sm border-0 rounded-3 ${kpi.bg}">
                    <div class="card-body p-3 text-start">
                        <small class="card-title fw-bold text-muted">${kpi.icon} ${kpi.title}</small>
                        <h2 class="display-5 fw-bolder text-${kpi.color} mb-0">${kpi.value}</h2>
                    </div>
                </div>
            </div>
        `);
    });
}

function filterMapMarkers(filterType) {
    const openStatuses = ['NEW', 'ACKNOWLEDGED', 'DISPATCHED'];

    accidentMarkers.forEach(accMarkerObj => {
        const r = accMarkerObj.data;
        let show = false;

        if (filterType === 'ALL') {
            show = r.status !== 'RESOLVED';
        } else if (filterType === 'OPEN') {
            show = openStatuses.includes(r.status);
        } else if (filterType === 'SEVERE') {
            show = r.severity === 'Severe' && r.status !== 'RESOLVED';
        }

        const markerElement = accMarkerObj.marker._icon;
        if (markerElement) {
            markerElement.style.opacity = show ? 1 : 0;
            markerElement.style.transform = show ? 'scale(1)' : 'scale(0)';
        }
    });
}


// ---------------- Initialization ----------------

window.addEventListener("load",()=>{
    const splash = document.getElementById("splash");
    const main = document.getElementById("mainContent");
    const navbar = document.getElementById("navbar");

    setTimeout(()=>{
        splash.style.display="none";
        navbar.classList.remove("d-none");
        main.classList.remove("d-none");
        initMap();
        fetchReports();
        fetchKPIs(); 
        updateChart();
        
        miraSpeak("Welcome to the Smart Accident System."); 
        
        // Generate the FIRST accident 5 seconds after load
        setTimeout(generateAccident, 5000); 
        
        // Set the regular, slower interval for subsequent accidents
        setInterval(generateAccident, 30000); 
        
        setInterval(updateChart,10000);
        setInterval(fetchKPIs, 10000); 
    },3000);
});


// Tabs (Unchanged)
document.querySelectorAll(".nav-link").forEach(link => {
    link.addEventListener("click", e => {
        e.preventDefault();
        const tab = link.dataset.tab;
        document.querySelectorAll("#dashboardTab, #reportsTab, #sosTab").forEach(t => t.classList.add("d-none"));
        document.getElementById(tab + "Tab").classList.remove("d-none");
        document.querySelectorAll(".nav-link").forEach(l => l.classList.remove("active"));
        link.classList.add("active");
    });
});

// Map + Vehicles 
function initMap(){
    // Set Map Center to India and Zoom 
    map = L.map('map').setView([20.5937, 78.9629], 5); 
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18}).addTo(map);

    carIcon = L.icon({iconUrl:'/static/images/car.png',iconSize:[40,40],iconAnchor:[20,20]});
    bikeIcon = L.icon({iconUrl:'/static/images/bike.png',iconSize:[30,30],iconAnchor:[15,15]});
    
    accidentIcon = L.icon({iconUrl:'/static/images/red_accident.png',iconSize:[40,40],iconAnchor:[20,20], className: 'pulse-marker'});
    arrivedAccIcon = L.icon({iconUrl:'/static/images/green_accident.png',iconSize:[40,40],iconAnchor:[20,20]}); 
    
    ambulanceIcon = L.icon({iconUrl:'/static/images/ambulance.png',iconSize:[40,40],iconAnchor:[20,20], className: 'available-amb'});
    busyAmbIcon = L.icon({iconUrl:'/static/images/busy_ambulance.png',iconSize:[40,40],iconAnchor:[20,20], className: 'busy-amb'}); 

    fetch("/get_vehicles").then(r=>r.json()).then(data=>{
        data.forEach(v=>{
            const icon = v.type==="car"?carIcon:bikeIcon;
            const marker=L.marker([v.lat,v.lng],{icon:icon}).addTo(map);
            marker.vehicleNumber=v.vehicleNumber;
            marker.driverName=v.driver_name;
            marker.driverAge=v.driver_age;
            vehiclesArr.push(marker);
        });
    });

    fetch("/get_ambulances").then(r=>r.json()).then(data=>{
        data.forEach(a=>{
            const icon = a.busy ? busyAmbIcon : ambulanceIcon; 
            const marker=L.marker([a.lat,a.lng],{icon:icon,alt:a.id}).addTo(map);
            ambulancesArr.push(marker);
        });
    });

    // Move vehicles (using expanded and STRICT boundaries for all of India)
    setInterval(()=>{
        vehiclesArr.forEach(m=>{
            // Boundaries for India (Lat: 8 to 32, Lng: 68 to 97)
            const LAT_MIN = 8.0, LAT_MAX = 32.0;
            const LNG_MIN = 68.0, LNG_MAX = 97.0;

            let currentLat = m.getLatLng().lat;
            let currentLng = m.getLatLng().lng;
            
            // Calculate new candidate position with a smaller, smoother step (0.05)
            let newLat = currentLat + (Math.random()-0.5) * 0.05; 
            let newLng = currentLng + (Math.random()-0.5) * 0.05; 
            
            // Strict Boundary Check: Snaps vehicle back if it attempts to go outside
            if (newLat < LAT_MIN) newLat = LAT_MIN; 
            if (newLat > LAT_MAX) newLat = LAT_MAX;
            if (newLng < LNG_MIN) newLng = LNG_MIN; 
            if (newLng > LNG_MAX) newLng = LNG_MAX;
            
            m.setLatLng([newLat, newLng]);
        });
    }, 4000);
}

// Fetch Reports + SOS (Includes Status Filtering & Map Popups)
async function fetchReports(){
    const res=await fetch("/accidents");
    const data=await res.json();
    const tbody=document.querySelector("#reportTable tbody");
    const sosBody=document.querySelector("#sosTable tbody");
    tbody.innerHTML=""; sosBody.innerHTML="";
    
    allAccidentsData = data;
    
    // Get current filter value for SOS tab
    const filterValue = document.getElementById('sosFilter')?.value || 'OPEN';

    data.forEach(r=>{
        // Determine current status
        const currentStatus = r.status || 'NEW';
        const openStatuses = ['NEW', 'ACKNOWLEDGED', 'DISPATCHED'];
        
        // --- 1. REPORTS TAB (No change) ---
        tbody.insertAdjacentHTML("beforeend",
            `<tr><td>${r.id}</td><td>${r.vehicle_number}</td><td>${r.driver_name}</td><td>${r.driver_age}</td><td>${r.time}</td><td>${r.severity}</td><td><a href="/download/${r.id}" class="btn btn-sm btn-primary">⬇</a></td></tr>`
        );
        
        // --- 2. SOS TAB (Filtering logic) ---
        let displayRow = false;
        if (filterValue === 'ALL') { displayRow = true; } 
        else if (filterValue === 'NEW') { displayRow = (currentStatus === 'NEW'); } 
        else if (filterValue === 'OPEN') { displayRow = openStatuses.includes(currentStatus); } 
        else if (filterValue === 'RESOLVED') { displayRow = (currentStatus === 'RESOLVED'); }

        let actionHTML = '';
        const statusClass = currentStatus.toLowerCase(); 

        if (currentStatus === 'NEW') {
            actionHTML = `<button class="btn btn-sm btn-danger me-2" onclick="acknowledgeIncident(${r.id})">Acknowledge</button>`;
        } else if (currentStatus === 'ACKNOWLEDGED' || currentStatus === 'DISPATCHED') {
            currentDispatchIncidentId = r.id; 
            actionHTML = `
                <button class="btn btn-sm btn-info text-white me-2" 
                        onclick="openDispatchModal(${r.id}, '${r.severity}', ${r.latitude}, ${r.longitude})">
                    Dispatch/Update
                </button>
                <button class="btn btn-sm btn-success" onclick="resolveIncident(${r.id})">Resolve</button>
            `;
        } else if (currentStatus === 'RESOLVED') {
            actionHTML = `<span class="text-muted">Closed (${r.resolution_time || 'N/A'})</span>`;
        }
        
        if (displayRow) {
            sosBody.insertAdjacentHTML("beforeend",
                `<tr>
                    <td>${r.id}</td>
                    <td>${r.driver_name}</td>
                    <td>${r.driver_age}</td>
                    <td>${r.vehicle_number}</td>
                    <td><span class="status-tag ${statusClass}">${currentStatus}</span></td>
                    <td>${r.severity}</td>
                    <td>${r.time}</td>
                    <td>${actionHTML}</td>
                </tr>`
            );
        }
        
        // --- 3. MAP MARKER MANAGEMENT (ADD/UPDATE POP-UP) ---
        let existingMarker = accidentMarkers.find(m => m.id === r.id);
        
        if (currentStatus === 'RESOLVED' && existingMarker) {
            removeAccidentMarker(r.id); 
            return;
        }

        if (openStatuses.includes(currentStatus)) {
            // Build the dynamic popup content with action buttons
            const popupContent = `
                <h6>🚨 Incident #${r.id}</h6>
                <p class="mb-1"><strong>Status:</strong> <span class="badge bg-danger">${currentStatus}</span></p>
                <p class="mb-1"><strong>Severity:</strong> ${r.severity}</p>
                <p class="mb-2"><strong>Vehicle:</strong> ${r.vehicle_number}</p>
                <div class="d-flex justify-content-center">
                    ${actionHTML}
                </div>
            `;
            
            if (!existingMarker) {
                 const marker = L.marker([r.latitude,r.longitude],{icon:accidentIcon, alt: r.id}).addTo(map);
                 marker.bindPopup(popupContent, { minWidth: 200 }); // Bind popup on creation
                 accidentMarkers.push({id: r.id, marker: marker, data: r});
            } else {
                 existingMarker.data = r;
                 
                 // Update marker icon if status changes to DISPATCHED
                 if (currentStatus === 'DISPATCHED' && existingMarker.marker.options.icon.options.className === 'pulse-marker') {
                     existingMarker.marker.setIcon(arrivedAccIcon);
                 }
                 
                 // Update the popup content dynamically
                 existingMarker.marker.setPopupContent(popupContent);
            }
        }
    });
    filterMapMarkers(document.getElementById('mapFilter').value); 
}

// Generate Accident
async function generateAccident(){
    const res=await fetch("/generate");
    const data=await res.json();
    const acc=data.data;
    
    const marker = L.marker([acc.latitude,acc.longitude],{icon:accidentIcon, alt: acc.id}).addTo(map);
    accidentMarkers.push({id: acc.id, marker: marker, data: acc});

    miraSpeak(`Alert! Severe accident detected for vehicle ${acc.vehicle_number}.`); 
    
    currentDispatchIncidentId = acc.id; 
    
    fetchReports();
    sendAmbulance(acc);
    filterMapMarkers(document.getElementById('mapFilter').value); 
}

// Ambulance Routing (Unchanged)
async function sendAmbulance(acc){
    const res=await fetch(`/nearest_ambulance/${acc.id}`);
    if(!res.ok)return;
    const data=await res.json();
    const amb=data.ambulance;
    
    let ambMarker = ambulancesArr.find(a => a.options.alt == amb.id);
    if (ambMarker) {
        ambMarker.setIcon(busyAmbIcon);
    }
    
    let steps=50,i=0;
    let latStep=(acc.latitude-amb.lat)/steps;
    let lngStep=(acc.longitude-amb.lng)/steps;
    const move=setInterval(()=>{
        if(i>=steps){ 
            clearInterval(move); 
            const accMarkerObj = accidentMarkers.find(m => m.id === acc.id);
            if (accMarkerObj) {
                accMarkerObj.marker.setIcon(arrivedAccIcon);
            }
            return; 
        }
        if (ambMarker) {
            ambMarker.setLatLng([amb.lat+latStep*i, amb.lng+lngStep*i]);
        }
        i++;
    },100);
}

// Accident Chart (Unchanged)
let accidentChartCtx=document.getElementById('accidentChart')?.getContext('2d');
let accidentChart=null;
function updateChart(){
    fetch("/accidents").then(r=>r.json()).then(data=>{
        const accidentCounts = {Minor: 0, Major: 0, Severe: 0};
        data.forEach(a => accidentCounts[a.severity]++);

        const labels = ['Minor', 'Major', 'Severe'];
        const counts = [accidentCounts.Minor, accidentCounts.Major, accidentCounts.Severe];
        const backgroundColors = ['green', 'orange', 'red'];
        
        if(accidentChart){
            accidentChart.data.datasets[0].data = counts;
            accidentChart.update();
        }else if(accidentChartCtx){
            accidentChart=new Chart(accidentChartCtx,{
                type:'bar',
                data:{
                    labels: labels,
                    datasets:[{label:'Accident Count', data:counts, backgroundColor:backgroundColors}]
                },
                options:{
                    responsive:true, 
                    plugins:{legend:{display:false}}, 
                    scales:{y:{beginAtZero:true, ticks: { precision: 0 }}}, 
                    tooltips: { mode: 'index', intersect: false }
                }
            });
        }
    });
}