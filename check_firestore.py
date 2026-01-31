import firebase_admin
from firebase_admin import credentials, firestore
import os

# Initialize Firebase
cred_path = 'backend/serviceAccountKey.json'
cred = credentials.Certificate(cred_path)
if not firebase_admin._apps:
    firebase_admin.initialize_app(cred)
db = firestore.client()

def check_data():
    items = db.collection('menu_items').get()
    print(f"Total Menu Items in Firestore: {len(items)}")
    for item in items[:3]:
        print(f" - {item.to_dict().get('name_ar')}")
        
    devices = db.collection('gaming_devices').get()
    print(f"Total Gaming Devices in Firestore: {len(devices)}")

if __name__ == '__main__':
    check_data()
