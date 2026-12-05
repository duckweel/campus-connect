import os
from uuid import UUID

from dotenv import load_dotenv
from flask import Flask, jsonify, request
from postgrest import APIError
from supabase import Client, create_client


load_dotenv()

SUPABASE_URL = os.environ.get("SUPABASE_URL")
SUPABASE_KEY = os.environ.get("SUPABASE_PUBLISHABLE_KEY")
if not SUPABASE_URL or not SUPABASE_KEY:
    raise RuntimeError("SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be set")

app = Flask(__name__)
supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)


@app.after_request
def add_cors_headers(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return response


@app.route("/", methods=["GET"])
def index():
    return jsonify({
        "name": "events-api",
        "status": "ok",
        "endpoints": [
            "GET /api/events",
            "GET /api/events/<id>",
            "GET /api/users/<id>",
            "POST /api/registrations",
            "GET /api/me/registrations",
            "GET /api/events/<id>/registrations",
        ],
    })


@app.route("/api/events", methods=["GET"])
def list_events():
    try:
        query = supabase.table("events").select("*").order("title")
        status = request.args.get("status")
        if status:
            query = query.eq("status", status)
        return jsonify(query.execute().data)
    except APIError as error:
        return database_error(error)
    except Exception as error:
        return database_error(error)


@app.route("/api/events/<event_id>", methods=["GET"])
def get_event(event_id):
    try:
        result = (supabase.table("events").select("*").eq("id", event_id)
                  .limit(1).execute())
        if not result.data:
            return jsonify({"error": "Event not found"}), 404
        return jsonify(result.data[0])
    except APIError as error:
        return database_error(error)
    except Exception as error:
        return database_error(error)


@app.route("/api/users/<user_id>", methods=["GET"])
def get_user(user_id):
    if not is_uuid(user_id):
        return jsonify({"error": "user_id must be a valid UUID"}), 400

    try:
        result = (supabase.table("users").select("id,role").eq("id", user_id)
                  .limit(1).execute())
        if not result.data:
            return jsonify({"error": "User not found"}), 404
        return jsonify(result.data[0])
    except APIError as error:
        return database_error(error)
    except Exception as error:
        return database_error(error)


@app.route("/api/registrations", methods=["POST", "OPTIONS"])
def create_registration():
    if request.method == "OPTIONS":
        return ("", 204)

    payload = request.get_json(silent=True) or {}
    user_id = payload.get("user_id")
    event_id = payload.get("event_id")
    if not user_id or not event_id:
        return jsonify({"error": "user_id and event_id are required"}), 400
    if not is_uuid(user_id):
        return jsonify({"error": "user_id must be a valid UUID"}), 400
    if not is_uuid(event_id):
        return jsonify({"error": "event_id must be a valid UUID"}), 400

    try:
        event_result = (supabase.table("events").select("id,capacity")
                        .eq("id", event_id).limit(1).execute())
        if not event_result.data:
            return jsonify({"error": "Event not found"}), 404

        user_result = (supabase.table("users").select("id")
                       .eq("id", user_id).limit(1).execute())
        if not user_result.data:
            return jsonify({"error": "User not found"}), 404

        existing = (supabase.table("registrations").select("id")
                    .eq("user_id", user_id).eq("event_id", event_id)
                    .limit(1).execute())
        if existing.data:
            return jsonify({"error": "User is already registered for this event"}), 409

        capacity = event_result.data[0].get("capacity")
        if capacity is not None:
            registered = (supabase.table("registrations").select("id", count="exact")
                          .eq("event_id", event_id).execute())
            if (registered.count or 0) >= capacity:
                return jsonify({"error": "Event capacity has been reached"}), 409

        created = (supabase.table("registrations")
                   .insert({"user_id": user_id, "event_id": event_id}).execute())
        return jsonify(created.data[0] if created.data else {}), 201
    except APIError as error:
        if getattr(error, "code", None) == "23505":
            return jsonify({"error": "User is already registered for this event"}), 409
        return database_error(error)
    except Exception as error:
        return database_error(error)


@app.route("/api/me/registrations", methods=["GET"])
def list_my_registrations():
    try:
        query = supabase.table("registrations").select(
            "id,user_id,event_id,created_at,users(id,email,role),events(id,organizer_id,title,capacity,status)"
        )
        user_id = request.args.get("user_id")
        if not user_id:
            return jsonify({"error": "user_id is required"}), 400
        if not is_uuid(user_id):
            return jsonify({"error": "user_id must be a valid UUID"}), 400
        query = query.eq("user_id", user_id)
        return jsonify(query.order("created_at", desc=True).execute().data)
    except APIError as error:
        return database_error(error)
    except Exception as error:
        return database_error(error)


@app.route("/api/events/<event_id>/registrations", methods=["GET"])
def list_event_registrations(event_id):
    try:
        event = (supabase.table("events").select("id")
                 .eq("id", event_id).limit(1).execute())
        if not event.data:
            return jsonify({"error": "Event not found"}), 404

        result = (supabase.table("registrations")
                  .select("id,user_id,event_id,created_at,users(id,email,role)")
                  .eq("event_id", event_id).order("created_at", desc=True)
                  .execute())
        return jsonify(result.data)
    except APIError as error:
        return database_error(error)
    except Exception as error:
        return database_error(error)


def database_error(error):
    # A network failure is an unavailable dependency, not an application error.
    if error.__class__.__name__ in {"ConnectError", "ConnectTimeout", "ReadTimeout"}:
        return jsonify({
            "error": "Supabase is unreachable. Check outbound HTTPS access to the Supabase project.",
        }), 503
    message = getattr(error, "message", None) or str(error) or "Database request failed"
    return jsonify({"error": message}), 500


def is_uuid(value):
    try:
        UUID(str(value))
        return True
    except (ValueError, TypeError, AttributeError):
        return False


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "5000")), debug=False)
