import firebase_admin
from firebase_admin import credentials, firestore, storage
from datetime import datetime
import os
import threading
import time
from sqlalchemy import event
from database import Session, SyncLog, MenuItem, Order, GamingDevice, Booking

def register_sync_listeners():
    """Register SQLAlchemy event listeners to log changes for sync"""
    
    def log_change(mapper, connection, target, action):
        # We use a new connection/session to avoid issues with the current transaction
        table_name = target.__tablename__
        record_id = target.id
        
        # Don't log if the table is sync_log itself
        if table_name == 'sync_log':
            return
            
        # Insert into SyncLog
        connection.execute(
            SyncLog.__table__.insert().values(
                table_name=table_name,
                record_id=record_id,
                action=action,
                status='pending',
                created_at=datetime.utcnow()
            )
        )

    # Models to track
    models = [MenuItem, Order, GamingDevice, Booking]
    
    for model in models:
        event.listen(model, 'after_insert', lambda m, c, t: log_change(m, c, t, 'insert'))
        event.listen(model, 'after_update', lambda m, c, t: log_change(m, c, t, 'update'))
        event.listen(model, 'after_delete', lambda m, c, t: log_change(m, c, t, 'delete'))

class FirebaseSync:
    def __init__(self, service_account_path='backend/serviceAccountKey.json'):
        self.service_account_path = service_account_path
        self.db = None
        self.bucket = None
        self.initialized = False
        
        if os.path.exists(self.service_account_path):
            try:
                cred = credentials.Certificate(self.service_account_path)
                firebase_admin.initialize_app(cred, {
                    'storageBucket': 'topgame-storage.firebasestorage.app'
                })
                self.db = firestore.client()
                self.bucket = storage.bucket()
                self.initialized = True
                print("✅ Firebase initialized successfully")
            except Exception as e:
                print(f"❌ Firebase initialization error: {e}")
        else:
            print(f"⚠️ Firebase service account key not found at {self.service_account_path}")

    def sync_record(self, table_name, record_id, action):
        """Push a local record change to Firestore"""
        if not self.initialized:
            return False
            
        session = Session()
        try:
            model_map = {
                'menu_items': MenuItem,
                'orders': Order,
                'gaming_devices': GamingDevice,
                'bookings': Booking
            }
            
            model = model_map.get(table_name)
            if not model:
                return False
                
            record = session.query(model).get(record_id)
            if not record:
                return False
            
            # Convert record to dict, excluding internal SQL/relation fields
            data = record.to_dict()
            
            # Add metadata
            data['last_sync'] = datetime.utcnow()
            
            # Sync to Firestore
            doc_ref = self.db.collection(table_name).document(str(record_id))
            if action == 'delete':
                doc_ref.delete()
            else:
                doc_ref.set(data, merge=True)
                
            # Mark as synced locally
            record.synced = True
            session.commit()
            return True
            
        except Exception as e:
            print(f"❌ Sync error for {table_name}:{record_id}: {e}")
            return False
        finally:
            session.close()

    def background_sync_worker(self):
        """Worker that processes the SyncLog table periodically"""
        while True:
            if self.initialized:
                session = Session()
                try:
                    pending = session.query(SyncLog).filter(SyncLog.status == 'pending').limit(10).all()
                    for log in pending:
                        success = self.sync_record(log.table_name, log.record_id, log.action)
                        if success:
                            log.status = 'synced'
                            log.last_attempt = datetime.utcnow()
                        else:
                            log.attempts += 1
                            log.status = 'error' if log.attempts > 5 else 'pending'
                            log.last_attempt = datetime.utcnow()
                        session.commit()
                except Exception as e:
                    print(f"❌ Background sync worker error: {e}")
                finally:
                    session.close()
            time.sleep(60) # Sync every minute

    def start_remote_listeners(self):
        """Listen for incoming orders/bookings from Firestore"""
        if not self.initialized:
            return

        def on_order_snapshot(col_snapshot, changes, read_time):
            for change in changes:
                if change.type.name == 'ADDED':
                    doc = change.document.to_dict()
                    if doc.get('source') == 'cloud':
                        self.process_remote_order(change.document.id, doc)

        def on_booking_snapshot(col_snapshot, changes, read_time):
            for change in changes:
                if change.type.name == 'ADDED':
                    doc = change.document.to_dict()
                    if doc.get('source') == 'cloud':
                        self.process_remote_booking(change.document.id, doc)

        # Start listeners
        self.db.collection('orders').on_snapshot(on_order_snapshot)
        self.db.collection('bookings').on_snapshot(on_booking_snapshot)
        print("📡 Firestore Remote Listeners Active")

    def process_remote_order(self, cloud_id, data):
        """Save a remote cloud order into the local database"""
        session = Session()
        try:
            # Check if already processed (could use a field or cloud_id)
            # For simplicity, we create a new order
            new_order = Order(
                table_number=data.get('table_number'),
                total_amount=data.get('total_amount', 0),
                status='new',
                created_at=datetime.utcnow()
            )
            session.add(new_order)
            session.flush() # Get order ID

            # Add items
            for item in data.get('items', []):
                order_item = OrderItem(
                    order_id=new_order.id,
                    menu_item_id=item.get('menu_item_id'),
                    quantity=item.get('quantity', 1),
                    price=item.get('price', 0)
                )
                session.add(order_item)
            
            session.commit()
            print(f"📥 Remote Order Received: {new_order.id} (Table {new_order.table_number})")
            
            # Optional: Emit socket event to notify staff
            # This would require passing the socketio instance or app context
        except Exception as e:
            print(f"❌ Error processing remote order: {e}")
            session.rollback()
        finally:
            session.close()

    def process_remote_booking(self, cloud_id, data):
        """Save a remote cloud booking into the local database"""
        session = Session()
        try:
            new_booking = Booking(
                device_id=data.get('device_id'),
                player_name=data.get('player_name'),
                table_number=data.get('table_number'),
                start_time=datetime.fromisoformat(data.get('start_time').replace('Z', '')),
                duration_minutes=data.get('duration_minutes'),
                status='pending',
                created_at=datetime.utcnow(),
                booking_code=cloud_id[:6].toUpperCase()
            )
            session.add(new_booking)
            session.commit()
            print(f"📥 Remote Booking Received: {new_booking.id} for Device {new_booking.device_id}")
        except Exception as e:
            print(f"❌ Error processing remote booking: {e}")
            session.rollback()
        finally:
            session.close()

def start_sync_service():
    register_sync_listeners()
    sync_service = FirebaseSync()
    
    # Background outgoing sync
    thread = threading.Thread(target=sync_service.background_sync_worker, daemon=True)
    thread.start()
    
    # Background incoming listener
    sync_service.start_remote_listeners()
    
    return sync_service
