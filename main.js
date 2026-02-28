const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const xml2js = require('xml2js');

let mainWindow;

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 800,
        height: 600,
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false
        },
        autoHideMenuBar: true,
        title: 'TCX Interpolator'
    });

    mainWindow.loadFile('index.html');
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
    }
});

// IPC Handler for interpolering
ipcMain.handle('interpolate-tcx', async (event, inputFile) => {
    try {
        // Læs TCX fil
        const xmlContent = fs.readFileSync(inputFile, 'utf8');
        
        // Send progress
        event.sender.send('progress', { step: 'parse', percent: 10 });
        
        // Parse XML
        const parser = new xml2js.Parser();
        const result = await parser.parseStringPromise(xmlContent);
        
        event.sender.send('progress', { step: 'interpolate', percent: 30 });
        
        // Find trackpoints
        const activities = result.TrainingCenterDatabase.Activities[0].Activity;
        
        let totalOriginal = 0;
        let totalInterpolated = 0;
        
        activities.forEach((activity, actIndex) => {
            activity.Lap.forEach((lap, lapIndex) => {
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
                    const timeDiff = (nextTime - currentTime) / 1000;
                    
                    // Interpoler mellem punkterne
                    for (let sec = 1; sec < timeDiff; sec++) {
                        const ratio = sec / timeDiff;
                        const interpolatedPoint = createInterpolatedPoint(current, next, currentTime, sec, ratio);
                        interpolated.push(interpolatedPoint);
                    }
                    
                    // Send progress
                    const progress = 30 + ((i / trackpoints.length) * 40);
                    event.sender.send('progress', { step: 'interpolate', percent: progress });
                }
                
                // Tilføj sidste punkt
                interpolated.push(trackpoints[trackpoints.length - 1]);
                
                totalInterpolated += interpolated.length;
                
                // Erstat med interpolerede data
                lap.Track[0].Trackpoint = interpolated;
            });
        });
        
        event.sender.send('progress', { step: 'build', percent: 80 });
        
        // Konverter tilbage til XML
        const builder = new xml2js.Builder();
        const xml = builder.buildObject(result);
        
        // Generer output filnavn
        const parsedPath = path.parse(inputFile);
        const outputFile = path.join(parsedPath.dir, `${parsedPath.name}_interpolated${parsedPath.ext}`);
        
        event.sender.send('progress', { step: 'save', percent: 90 });
        
        // Gem fil
        fs.writeFileSync(outputFile, xml);
        
        event.sender.send('progress', { step: 'done', percent: 100 });
        
        return {
            success: true,
            outputFile,
            stats: {
                original: totalOriginal,
                interpolated: totalInterpolated,
                increase: totalInterpolated - totalOriginal
            }
        };
        
    } catch (error) {
        return {
            success: false,
            error: error.message
        };
    }
});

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
        
        point.Extensions = [{
            'ns3:TPX': [{
                'ns3:Watts': [Math.round(interpolateValue(
                    parseFloat(currentExt['ns3:Watts'][0]),
                    parseFloat(nextExt['ns3:Watts'][0]),
                    ratio
                ))],
                'ns3:Speed': [interpolateValue(
                    parseFloat(currentExt['ns3:Speed'][0]),
                    parseFloat(nextExt['ns3:Speed'][0]),
                    ratio
                ).toFixed(2)]
            }]
        }];
    }
    
    return point;
}

function interpolateValue(start, end, ratio) {
    return start + (end - start) * ratio;
}
