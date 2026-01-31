import requests
import json

payload = {
    "table_number": "1",
    "items": [
        {
            "menu_item_id": 1,
            "quantity": 1
        }
    ]
}

try:
    response = requests.post("http://localhost:5000/api/orders", json=payload)
    print(f"Status Code: {response.status_code}")
    print("Response Text:")
    print(response.text)
except Exception as e:
    print(f"Error: {e}")
