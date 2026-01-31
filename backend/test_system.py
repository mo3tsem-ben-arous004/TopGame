import urllib.request
import urllib.parse
import json
import sys

BASE_URL = "http://localhost:5000"

def run_test(name, func):
    print(f"🔄 Running {name}...", end=" ", flush=True)
    try:
        func()
        print("✅ PASS")
    except Exception as e:
        print(f"❌ FAIL: {e}")
        return False
    return True

def test_menu():
    url = f"{BASE_URL}/api/menu"
    with urllib.request.urlopen(url) as response:
        if response.status != 200:
            raise Exception(f"Status {response.status}")
        data = json.loads(response.read().decode())
        if not data.get('success'):
            raise Exception("Success flag false")
        if len(data.get('items', [])) == 0:
            raise Exception("No menu items found")

def test_create_order():
    url = f"{BASE_URL}/api/orders"
    payload = {
        "table_number": "TEST-AUTO",
        "items": [
            {"menu_item_id": 1, "quantity": 2},
            {"menu_item_id": 2, "quantity": 1}
        ]
    }
    data_json = json.dumps(payload).encode('utf-8')
    req = urllib.request.Request(url, data=data_json, headers={'Content-Type': 'application/json'}, method='POST')
    
    with urllib.request.urlopen(req) as response:
        if response.status != 201:
            raise Exception(f"Status {response.status}")
        data = json.loads(response.read().decode())
        if not data.get('success'):
            raise Exception("Success flag false")
        return data['order']['id']

def test_qr_generate():
    url = f"{BASE_URL}/api/qr/generate"
    payload = {"table_id": "VIP-TEST"}
    data_json = json.dumps(payload).encode('utf-8')
    req = urllib.request.Request(url, data=data_json, headers={'Content-Type': 'application/json'}, method='POST')
    
    with urllib.request.urlopen(req) as response:
        if response.status != 200:
            raise Exception(f"Status {response.status}")
        data = json.loads(response.read().decode())
        if not data.get('success'):
            raise Exception("Success flag false")
        if not data.get('qr_image', '').startswith('data:image/png;base64'):
            raise Exception("Invalid QR image data")

if __name__ == "__main__":
    print("🧪 Starting System Self-Test\n")
    
    success = True
    success &= run_test("Check Menu API", test_menu)
    
    # We need to capture the order ID if we wanted to check status, but for now just creating is enough
    success &= run_test("Create Order API", test_create_order)
    
    success &= run_test("Generate QR API", test_qr_generate)
    
    print("\n" + "="*30)
    if success:
        print("🎉 ALL SYSTEMS GO! The server is running correctly.")
    else:
        print("⚠️ Some tests failed. Check server logs.")
