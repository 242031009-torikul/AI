# Street Watch — Pedestrian and Car Object Detection

Street Watch is a web-based object detection application for identifying **pedestrians** and **cars** in photos, video files, and webcam streams. The project contains a browser-based frontend and a Python Flask backend that runs an ONNX object-detection model. Detection history and statistics can be stored in MySQL when a database is configured.

## Live application

https://torikulislampatoary009.github.io/object_detector_frontend

## Source code

- Frontend: https://github.com/torikulislampatoary009/object_detector_
- Backend: https://github.com/torikulislampatoary009/object_detector_backend

## Features

- Photo upload and object detection.
- Video-file processing with play/pause control.
- Live webcam detection (requires browser camera permission and HTTPS or localhost).
- Bounding boxes, class labels, and confidence scores.
- Pedestrian and car counters.
- Adjustable minimum confidence threshold.
- Optional saving of detection runs.
- Paginated history, record deletion, and aggregate statistics.
- API/model/database health status.

## Architecture

1. **Frontend:** HTML, CSS, and vanilla JavaScript. The browser captures media, sends frames to the backend, and renders bounding boxes on a canvas.
2. **Backend:** Python Flask API. It validates uploaded images, decodes them with OpenCV, and calls the detector.
3. **Inference:** ONNX Runtime with CPU execution; OpenCV is used for image handling and non-maximum suppression.
4. **Database:** MySQL through PyMySQL. The backend creates `detections` and `detection_boxes` tables automatically when the database is available.
5. **Hosting:** Frontend is configured for GitHub Pages. The backend README and `render.yaml` describe Render deployment. Aiven MySQL can be used for persistent history.

## Repository structure

### Frontend

```text
object_detector_frontend/
├── index.html
├── style.css
├── config.js
└── app.js
```

### Backend

```text
object_detector_backend/
├── app.py
├── config.py
├── db.py
├── detector.py
├── requirements.txt
├── render.yaml
├── schema.sql
├── models/
│   ├── best.onnx
│   └── classes.json
└── tests/
    └── test_postprocess.py
```

## How detection works

1. The user chooses a photo, video, or webcam mode.
2. The frontend prepares an image/frame and sends it to `POST /api/detect` as multipart form data.
3. The Flask server decodes the image and passes it to the ONNX detector.
4. The detector resizes the image using letterboxing and runs inference.
5. Post-processing filters predictions by confidence, maps supported classes to `pedestrian` and `car`, and applies non-maximum suppression.
6. The API returns bounding boxes, confidence values, class counts, image dimensions, and inference time.
7. The frontend draws the results. If saving is enabled and MySQL is available, the backend stores the run and its boxes.

## API endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | Basic API service information |
| `GET` | `/api/health` | API, model, and database status |
| `POST` | `/api/detect` | Detect objects in an uploaded image/frame |
| `GET` | `/api/history?page=1&limit=10` | Paginated saved detection runs |
| `GET` | `/api/history/<id>` | Details and boxes for one run |
| `DELETE` | `/api/history/<id>` | Delete a saved run |
| `GET` | `/api/stats` | Aggregate run, pedestrian, car, and timing statistics |

### Detection request

`POST /api/detect` accepts `multipart/form-data`:

- `image` (required): image file/frame.
- `conf` (optional): confidence threshold, normally between `0.05` and `0.95`.
- `save` (optional): `true` or `false`.
- `source` (optional): `upload`, `video`, or `webcam`.

The response includes `detections`, `counts`, `image`, `inference_ms`, `saved`, `record_id`, and optionally `save_error`.

## Local setup

### 1. Backend

Use Python 3.11 (recommended by the deployment configuration).

```bash
cd object_detector_backend
python -m venv venv
```

Windows:

```bat
venv\Scripts\activate
```

macOS/Linux:

```bash
source venv/bin/activate
```

Install packages:

```bash
pip install -r requirements.txt
```

Copy `.env.example` to `.env` and fill in the database settings if history is required. Then run:

```bash
python app.py
```

The API will be available at:

`http://localhost:5000`

Check:

`http://localhost:5000/api/health`

The model file must exist at `models/best.onnx` (or set `MODEL_PATH` to its location).

### 2. Frontend

Open `config.js` and set `API_BASE_URL` to the backend address:

```js
window.APP_CONFIG = {
  API_BASE_URL: "http://localhost:5000"
};
```

Serve the frontend folder with a local static web server (recommended), rather than opening the HTML file directly. For example, in VS Code use the Live Server extension and open `index.html`.

For local webcam access, use `localhost` or HTTPS. Ensure the browser has camera permission.

## Environment variables

Set these in the backend `.env` file for local development or in the hosting provider's environment settings for deployment.

| Variable | Purpose |
|---|---|
| `DB_HOST` | MySQL host |
| `DB_PORT` | MySQL port (default `3306`) |
| `DB_USER` | MySQL username |
| `DB_PASSWORD` | MySQL password |
| `DB_NAME` | Database name |
| `DB_SSL_MODE` | `REQUIRED` (default), `VERIFY`, or `DISABLED` |
| `DB_SSL_CA` | CA certificate contents; used with `VERIFY` |
| `CONF_THRESHOLD` | Default confidence threshold (default `0.35`) |
| `IOU_THRESHOLD` | NMS IoU threshold (default `0.45`) |
| `CORS_ORIGINS` | Allowed frontend origins, comma-separated; default `*` |
| `MODEL_PATH` | Model path (default `models/best.onnx`) |
| `MAX_UPLOAD_MB` | Maximum upload size in MB (default `8`) |
| `ORT_THREADS` | ONNX Runtime intra-op CPU threads (default `1`) |

**Security:** Never commit `.env`, database passwords, API secrets, or private certificates to GitHub. Use the hosting provider's secret/environment-variable settings.

## Database tables

- `detections`: one row per saved detection run, including source, filename, image dimensions, class counts, inference time, and timestamp.
- `detection_boxes`: one row per detected object, including label, confidence, and bounding-box coordinates. It references `detections` with cascading deletion.

Tables are created automatically when the backend connects successfully.

## Deployment notes

### Frontend — GitHub Pages

1. Push the frontend files to the frontend repository.
2. Confirm `config.js` points to the deployed backend URL.
3. Enable GitHub Pages for the correct branch/folder in repository settings.
4. Open the published live URL and check the server status indicator.

### Backend — Render

The backend repository includes `render.yaml`. Typical settings:

- Runtime: Python 3.11
- Build command: `pip install -r requirements.txt`
- Start command: `gunicorn app:app --workers 1 --threads 2 --timeout 120 --bind 0.0.0.0:$PORT`
- Health check path: `/api/health`

Add the `DB_*` environment variables in Render. Do not place credentials in source code.

### MySQL — Aiven or another MySQL provider

Create a MySQL service and copy its host, port, database, username, and password into the backend environment variables. Use `DB_SSL_MODE=REQUIRED` for the standard encrypted Aiven connection. If the database is unavailable, inference can still work, but saving and history endpoints will not be available.

**Free-tier note:** A free backend service may sleep when idle. The first request after inactivity can take longer. Free database plans may also have availability or storage limitations.

## Testing

The backend includes a focused post-processing test:

```bash
python tests/test_postprocess.py
```

This test uses synthetic model output to check class mapping, non-maximum suppression behavior, and letterbox dimensions. It does not measure real-world model accuracy.

## Current scope and limitations

- The configured detector maps the supported output classes to pedestrians and cars.
- Detection accuracy depends on the trained model and the input image conditions.
- Video and webcam inference require repeated network requests and can be affected by latency and hosting resources.
- Database-backed history requires a reachable MySQL service.
- The application is a project prototype and should not be used as a safety-critical traffic monitoring system.

## Contributor

- **Torikul Islam Patoary** — Student ID: **242031009**

## Academic report

A project report PDF can be uploaded separately to Google Classroom. This README documents the project for the GitHub repository.
