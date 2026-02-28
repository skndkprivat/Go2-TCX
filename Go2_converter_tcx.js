// tcx-interpolator.js
const fs = require('fs');
const xml2js = require('xml2js');

// Beregn hastighed (m/s) fra watt ved hjælp af cykling fysik-model
// Parametre: 75kg rytter, CdA=0.3, Crr=0.005, lufttæthed=1.225 kg/m³
function wattsToSpeed(watts) {
    if (watts <= 0) return 0;
    const mass = 75;
    const g = 9.81;
    const Crr = 0.005;
    const CdA = 0.3;
    const rho = 1.225;
    for (let v = 0.05; v < 30; v += 0.01) {
        const P = (Crr * mass * g) * v + 0.5 * CdA * rho * v * v * v;
        if (P >= watts) return v;
    }
    return 20;
}

async function interpolateTCX(inputFile, outputFile) {
    // Læs TCX fil
    const xmlContent = fs.readFileSync(inputFile, 'utf8');

    // Parse XML
    const parser = new xml2js.Parser();
    const result = await parser.parseStringPromise(xmlContent);

    // Find trackpoints
    const activities = result.TrainingCenterDatabase.Activities[0].Activity;

    let totalOriginal = 0;
    let totalInterpolated = 0;

    activities.forEach(activity => {
        activity.Lap.forEach(lap => {
            const trackpoints = lap.Track[0].Trackpoint;
            const interpolated = [];

            totalOriginal += trackpoints.length;

            for (let i = 0; i < trackpoints.length - 1; i++) {
                const current = trackpoints[i];
                const next = trackpoints[i + 1];

                // Tilføj nuværende punkt
                interpolated.push(current);

                // Beregn tidsforskel
                const currentTime = new Date(current.Time[0]);
                const nextTime = new Date(next.Time[0]);
                const timeDiff = (nextTime - currentTime) / 1000; // sekunder

                // Interpoler mellem punkterne
                for (let sec = 1; sec < timeDiff; sec++) {
                    const ratio = sec / timeDiff;
                    const interpolatedPoint = createInterpolatedPoint(current, next, currentTime, sec, ratio);
                    interpolated.push(interpolatedPoint);
                }
            }

            // Tilføj sidste punkt
            interpolated.push(trackpoints[trackpoints.length - 1]);

            totalInterpolated += interpolated.length;

            // Beregn og indsæt DistanceMeters + Speed baseret på watt
            let accumulatedDistance = 0;
            let totalWatts = 0, maxWatts = 0, maxSpeed = 0, totalSpeed = 0, pointCount = 0;

            for (let i = 0; i < interpolated.length; i++) {
                const point = interpolated[i];

                // Hent watt fra Extensions
                let watts = 0;
                if (point.Extensions && point.Extensions[0]['ns3:TPX']) {
                    const tpx = point.Extensions[0]['ns3:TPX'][0];
                    if (tpx['ns3:Watts']) {
                        watts = parseFloat(tpx['ns3:Watts'][0]) || 0;
                    }
                }

                const speed = wattsToSpeed(watts); // m/s

                // Beregn distance siden forrige punkt
                if (i > 0) {
                    const prevTime = new Date(interpolated[i-1].Time[0]);
                    const currTime = new Date(point.Time[0]);
                    const dt = (currTime - prevTime) / 1000;
                    accumulatedDistance += speed * dt;
                }

                // Indsæt DistanceMeters i trackpoint
                point.DistanceMeters = [parseFloat(accumulatedDistance.toFixed(2))];

                // Opdater ns3:Speed med beregnet hastighed
                if (point.Extensions && point.Extensions[0]['ns3:TPX']) {
                    point.Extensions[0]['ns3:TPX'][0]['ns3:Speed'] = [speed.toFixed(3)];
                }

                // Statistik til Lap-felter
                totalWatts += watts;
                totalSpeed += speed;
                if (watts > maxWatts) maxWatts = watts;
                if (speed > maxSpeed) maxSpeed = speed;
                pointCount++;
            }

            const avgWatts = pointCount > 0 ? totalWatts / pointCount : 0;
            const avgSpeed = pointCount > 0 ? totalSpeed / pointCount : 0;
            const totalSec = parseFloat(lap.TotalTimeSeconds[0]);
            // Kalorier: watt → kcal via mekanisk effektivitet ~25%
            const calories = Math.round(avgWatts * totalSec / (4184 * 0.25));

            // Opdater Lap med beregnede værdier
            lap.DistanceMeters = [parseFloat(accumulatedDistance.toFixed(2))];
            lap.Calories = [calories];
            lap.MaximumSpeed = [parseFloat(maxSpeed.toFixed(3))];
            lap.Intensity = lap.Intensity || ['Active'];
            // Lap Extensions: AvgSpeed, AvgWatts, MaxWatts
            lap.Extensions = [{
                'ns3:LX': [{
                    'ns3:AvgSpeed': [parseFloat(avgSpeed.toFixed(3))],
                    'ns3:AvgWatts': [Math.round(avgWatts)],
                    'ns3:MaxWatts': [maxWatts]
                }]
            }];

            // Erstat med interpolerede data
            lap.Track[0].Trackpoint = interpolated;
        });
    });

    // Konverter tilbage til XML
    const builder = new xml2js.Builder();
    const xml = builder.buildObject(result);

    // Gem fil
    fs.writeFileSync(outputFile, xml);
    console.log(`✓ Interpoleret fil gemt: ${outputFile}`);
    console.log(`  Original punkter: ${totalOriginal}`);
    console.log(`  Nye punkter: ${totalInterpolated}`);
}

function createInterpolatedPoint(current, next, startTime, secondsOffset, ratio) {
    const point = {
        Time: [new Date(startTime.getTime() + secondsOffset * 1000).toISOString()],
        AltitudeMeters: [interpolateValue(
            parseFloat(current.AltitudeMeters[0]), 
            parseFloat(next.AltitudeMeters[0]), 
            ratio
        )]
    };
    
    // Heart Rate
    if (current.HeartRateBpm && next.HeartRateBpm) {
        point.HeartRateBpm = [{
            Value: [Math.round(interpolateValue(
                parseFloat(current.HeartRateBpm[0].Value[0]),
                parseFloat(next.HeartRateBpm[0].Value[0]),
                ratio
            ))]
        }];
    }
    
    // Extensions (Watts, Speed)
    if (current.Extensions && next.Extensions) {
        const currentExt = current.Extensions[0]['ns3:TPX'][0];
        const nextExt = next.Extensions[0]['ns3:TPX'][0];
        
        const interpolatedWatts = Math.round(interpolateValue(
            parseFloat(currentExt['ns3:Watts'][0]),
            parseFloat(nextExt['ns3:Watts'][0]),
            ratio
        ));
        point.Extensions = [{
            'ns3:TPX': [{
                'ns3:Watts': [interpolatedWatts],
                'ns3:Speed': [wattsToSpeed(interpolatedWatts).toFixed(3)]
            }]
        }];
    }
    
    return point;
}

function interpolateValue(start, end, ratio) {
    return start + (end - start) * ratio;
}

// Kør programmet
if (require.main === module) {
    const args = process.argv.slice(2);
    if (args.length < 2) {
        console.log('Brug: node Go2_converter_tcx.js <input.tcx> <output.tcx>');
        process.exit(1);
    }
    
    interpolateTCX(args[0], args[1])
        .catch(err => console.error('Fejl:', err));
}

module.exports = { interpolateTCX };
