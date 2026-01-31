import firebase_admin
from firebase_admin import credentials, firestore
from database import Session, MenuItem, GamingDevice
import os

# Initialize Firebase
cred_path = 'backend/serviceAccountKey.json'
if not os.path.exists(cred_path):
    print(f"❌ Error: {cred_path} not found")
    exit(1)

cred = credentials.Certificate(cred_path)
firebase_admin.initialize_app(cred, {
    'storageBucket': 'topgame-storage.firebasestorage.app'
})
db = firestore.client()

def force_sync():
    session = Session()
    try:
        # Check if Firestore is reachable
        print("🔍 Checking Cloud Storage connectivity...")
        try:
            # Simple probe
            db.collection('test').document('probe').set({'time': datetime.utcnow()})
            print("✅ Cloud connection established.")
        except Exception as e:
            print(f"⚠️ Cloud connection failed: {e}")
            print("💡 Please ensure you have created the Database in Firebase Console.")
            return

        # 1. Sync Menu Items
        items = session.query(MenuItem).all()
        print(f"🔄 Syncing {len(items)} menu items...")
        for item in items:
            try:
                data = item.to_dict()
                db.collection('menu_items').document(str(item.id)).set(data)
                item.synced = True
            except Exception as e:
                print(f"❌ Failed to sync item {item.id}: {e}")
        
        # 2. Sync Gaming Devices
        devices = session.query(GamingDevice).all()
        print(f"🔄 Syncing {len(devices)} gaming devices...")
        for device in devices:
            try:
                data = device.to_dict()
                db.collection('gaming_devices').document(str(device.id)).set(data)
                device.synced = True
            except Exception as e:
                print(f"❌ Failed to sync device {device.id}: {e}")
            
        session.commit()
        print("✅ Force sync completed successfully!")
        
    except Exception as e:
        print(f"❌ Error during force sync: {e}")
    finally:
        session.close()

if __name__ == '__main__':
    force_sync()
