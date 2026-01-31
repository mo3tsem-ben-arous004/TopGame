"""
Flask Backend for QR Ordering System
Local network only - No internet required
"""
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
from flask_socketio import SocketIO, emit
from werkzeug.utils import secure_filename
from database import Session, MenuItem, Order, OrderItem, GamingDevice, Booking, SyncLog, Invoice, init_db
from sync_service import start_sync_service
from utils.invoice_generator import InvoiceGenerator
from datetime import datetime, timedelta
from sqlalchemy import and_, or_, func, text
import os
import uuid
import socket
import qrcode
import io
import base64
import random
import string
import threading
import time

app = Flask(__name__, static_folder='../frontend')
app.config['SECRET_KEY'] = 'local-qr-ordering-secret-key'
app.config['UPLOAD_FOLDER'] = os.path.join(os.path.dirname(__file__), '..', 'frontend', 'assets', 'images')
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)

CORS(app)
socketio = SocketIO(app, cors_allowed_origins="*")

# Initialize database
try:
    init_db()
except Exception as e:
    print(f"❌ Database initialization failed: {e}")
    import traceback
    traceback.print_exc()


# ==================== MENU ENDPOINTS ====================

@app.route('/api/menu', methods=['GET'])
def get_menu():
    """Get all menu items"""
    session = Session()
    try:
        items = session.query(MenuItem).filter_by(available=True).all()
        return jsonify({
            'success': True,
            'items': [item.to_dict() for item in items]
        })
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()


@app.route('/api/menu/category/<category>', methods=['GET'])
def get_menu_by_category(category):
    """Get menu items by category"""
    session = Session()
    try:
        items = session.query(MenuItem).filter_by(category=category, available=True).all()
        return jsonify({
            'success': True,
            'items': [item.to_dict() for item in items]
        })
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()


@app.route('/api/menu', methods=['POST'])
def add_menu_item():
    """Add new menu item with image"""
    session = Session()
    try:
        # Check if image is present
        if 'image' not in request.files:
            return jsonify({'success': False, 'error': 'No image provided'}), 400
        
        file = request.files['image']
        if file.filename == '':
            return jsonify({'success': False, 'error': 'No image selected'}), 400

        # Save image
        filename = secure_filename(f"{uuid.uuid4()}_{file.filename}")
        file.save(os.path.join(app.config['UPLOAD_FOLDER'], filename))
        image_url = f"/assets/images/{filename}"

        # Create item
        new_item = MenuItem(
            name_ar=request.form['name_ar'],
            name_en=request.form['name_en'],
            category=request.form['category'],
            price=float(request.form['price']),
            image_url=image_url,
            available=True
        )
        
        session.add(new_item)
        session.commit()
        
        return jsonify({
            'success': True,
            'item': new_item.to_dict()
        }), 201
    except Exception as e:
        session.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()

@app.route('/api/menu/<int:item_id>', methods=['DELETE'])
def delete_menu_item(item_id):
    """Delete menu item"""
    session = Session()
    try:
        item = session.query(MenuItem).get(item_id)
        if not item:
            return jsonify({'success': False, 'error': 'Item not found'}), 404
            
        session.delete(item)
        session.commit()
        return jsonify({'success': True})
    except Exception as e:
        session.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()

@app.route('/api/menu/<int:item_id>/availability', methods=['PUT'])
def toggle_availability(item_id):
    """Toggle menu item availability (staff only)"""
    session = Session()
    try:
        item = session.query(MenuItem).get(item_id)
        if not item:
            return jsonify({'success': False, 'error': 'Item not found'}), 404
        
        item.available = not item.available
        session.commit()
        
        return jsonify({
            'success': True,
            'item': item.to_dict()
        })
    except Exception as e:
        session.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()

@app.route('/api/qr/generate', methods=['POST'])
def generate_qr():
    """Generate QR code for a table"""
    try:
        data = request.json
        table_id = data.get('table_id')
        if not table_id:
            return jsonify({'success': False, 'error': 'Table ID is required'}), 400
            
        # Get local IP to ensure mobile devices can connect
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.connect(('8.8.8.8', 80))
            local_ip = s.getsockname()[0]
            s.close()
        except Exception:
            try:
                # Fallback to hostname-based IP
                local_ip = socket.gethostbyname(socket.gethostname())
            except:
                local_ip = '127.0.0.1'
        
        order_url = f"http://{local_ip}:5000/?table={table_id}"
        
        # Generate QR
        qr = qrcode.QRCode(
            version=1,
            error_correction=qrcode.constants.ERROR_CORRECT_L,
            box_size=10,
            border=4,
        )
        qr.add_data(order_url)
        qr.make(fit=True)
        
        img = qr.make_image(fill_color="black", back_color="white")
        
        # Convert to base64
        buffered = io.BytesIO()
        img.save(buffered, format="PNG")
        img_str = base64.b64encode(buffered.getvalue()).decode()
        
        return jsonify({
            'success': True,
            'qr_image': f"data:image/png;base64,{img_str}",
            'url': order_url
        })
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


# ==================== ORDER ENDPOINTS ====================

@app.route('/api/orders', methods=['GET'])
def get_orders():
    """Get all orders (staff only)"""
    session = Session()
    try:
        status_filter = request.args.get('status')
        ids_filter = request.args.get('ids')
        
        query = session.query(Order)
        
        if ids_filter:
            try:
                ids = [int(id) for id in ids_filter.split(',') if id.strip()]
                query = query.filter(Order.id.in_(ids))
            except ValueError:
                pass  # Ignore invalid IDs
        
        if status_filter and status_filter != 'all':
            query = query.filter_by(status=status_filter)
        
        orders = query.order_by(Order.created_at.desc()).all()
        return jsonify({
            'success': True,
            'orders': [order.to_dict() for order in orders]
        })
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()


@app.route('/api/orders/<int:order_id>', methods=['GET'])
def get_order(order_id):
    """Get specific order details"""
    session = Session()
    try:
        order = session.query(Order).get(order_id)
        if not order:
            return jsonify({'success': False, 'error': 'Order not found'}), 404
        
        return jsonify({
            'success': True,
            'order': order.to_dict()
        })
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()


@app.route('/api/orders', methods=['POST'])
def create_order():
    """Create new order"""
    session = Session()
    try:
        data = request.json
        
        # Validate required fields
        if not data.get('table_number') or not data.get('items'):
            return jsonify({'success': False, 'error': 'Missing required fields'}), 400
        
        # Create order
        order = Order(
            table_number=data['table_number'],
            notes=data.get('notes', ''),
            status='new'
        )
        session.add(order)
        session.flush()  # Get order ID
        
        # Add order items
        total_price = 0
        for item_data in data['items']:
            menu_item = session.query(MenuItem).get(item_data['menu_item_id'])
            if not menu_item:
                session.rollback()
                return jsonify({'success': False, 'error': f'Menu item {item_data["menu_item_id"]} not found'}), 404
            
            order_item = OrderItem(
                order_id=order.id,
                menu_item_id=menu_item.id,
                quantity=item_data['quantity'],
                price=menu_item.price * item_data['quantity']
            )
            session.add(order_item)
            total_price += order_item.price
        
        order.total_price = total_price
        session.commit()
        
        # Notify staff via WebSocket
        socketio.emit('new_order', order.to_dict())
        
        return jsonify({
            'success': True,
            'order': order.to_dict()
        }), 201
        
    except Exception as e:
        session.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()


@app.route('/api/orders/<int:order_id>/status', methods=['PUT'])
def update_order_status(order_id):
    """Update order status (staff only)"""
    session = Session()
    try:
        data = request.json
        new_status = data.get('status')
        
        if new_status not in ['new', 'preparing', 'ready', 'completed']:
            return jsonify({'success': False, 'error': 'Invalid status'}), 400
        
        order = session.query(Order).get(order_id)
        if not order:
            return jsonify({'success': False, 'error': 'Order not found'}), 404
        
        order.status = new_status
        order.updated_at = datetime.utcnow()
        session.commit()
        
        # Notify customer via WebSocket
        socketio.emit('order_status_update', {
            'order_id': order.id,
            'status': order.status,
            'table_number': order.table_number
        })
        
        return jsonify({
            'success': True,
            'order': order.to_dict()
        })
        
    except Exception as e:
        session.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()


# ==================== GAMING DEVICES ENDPOINTS ====================

def generate_booking_code():
    """Generate unique 4-character booking code"""
    while True:
        code = ''.join(random.choices(string.ascii_uppercase + string.digits, k=4))
        session = Session()
        existing = session.query(Booking).filter_by(booking_code=code).first()
        session.close()
        if not existing:
            return code


@app.route('/api/devices', methods=['GET'])
def get_devices():
    """Get all gaming devices with availability"""
    session = Session()
    try:
        devices = session.query(GamingDevice).all()
        return jsonify({
            'success': True,
            'devices': [device.to_dict() for device in devices]
        })
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()


@app.route('/api/devices/<int:device_id>', methods=['GET'])
def get_device(device_id):
    """Get specific device details"""
    session = Session()
    try:
        device = session.query(GamingDevice).get(device_id)
        if not device:
            return jsonify({'success': False, 'error': 'Device not found'}), 404
        
        return jsonify({
            'success': True,
            'device': device.to_dict()
        })
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()


@app.route('/api/devices', methods=['POST'])
def add_device():
    """Add new gaming device (staff only)"""
    session = Session()
    try:
        data = request.json
        
        new_device = GamingDevice(
            name=data['name'],
            device_type=data['device_type'],
            device_number=data['device_number'],
            price_per_hour=float(data['price_per_hour'])
        )
        
        session.add(new_device)
        session.commit()
        
        return jsonify({
            'success': True,
            'device': new_device.to_dict()
        }), 201
    except Exception as e:
        session.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()


@app.route('/api/devices/<int:device_id>/status', methods=['PUT'])
def update_device_status(device_id):
    """Update device status (staff only)"""
    session = Session()
    try:
        data = request.json
        device = session.query(GamingDevice).get(device_id)
        
        if not device:
            return jsonify({'success': False, 'error': 'Device not found'}), 404
        
        if 'status' in data:
            device.status = data['status']
        if 'current_session_end' in data:
            if data['current_session_end']:
                device.current_session_end = datetime.fromisoformat(data['current_session_end'])
            else:
                device.current_session_end = None
        if 'available' in data:
            device.available = data['available']
        
        session.commit()
        
        # Notify clients
        socketio.emit('device_status_changed', device.to_dict())
        
        return jsonify({
            'success': True,
            'device': device.to_dict()
        })
    except Exception as e:
        session.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()


@app.route('/api/devices/<int:device_id>/availability', methods=['GET'])
def check_device_availability(device_id):
    """Check device availability for a time range"""
    session = Session()
    try:
        start_time_str = request.args.get('start_time')
        end_time_str = request.args.get('end_time')
        
        if not start_time_str or not end_time_str:
            return jsonify({'success': False, 'error': 'Missing time parameters'}), 400
        
        start_time = datetime.fromisoformat(start_time_str)
        end_time = datetime.fromisoformat(end_time_str)
        
        # Check for conflicting bookings
        conflicts = session.query(Booking).filter(
            Booking.device_id == device_id,
            Booking.status.in_(['pending', 'active']),
            or_(
                and_(Booking.start_time <= start_time, Booking.end_time > start_time),
                and_(Booking.start_time < end_time, Booking.end_time >= end_time),
                and_(Booking.start_time >= start_time, Booking.end_time <= end_time)
            )
        ).all()
        
        return jsonify({
            'success': True,
            'available': len(conflicts) == 0,
            'conflicts': [booking.to_dict() for booking in conflicts]
        })
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()


# ==================== BOOKINGS ENDPOINTS ====================

@app.route('/api/bookings', methods=['GET'])
def get_bookings():
    """Get all bookings with optional filters"""
    session = Session()
    try:
        status_filter = request.args.get('status')
        device_id = request.args.get('device_id')
        date_filter = request.args.get('date')
        
        query = session.query(Booking)
        
        if status_filter and status_filter != 'all':
            query = query.filter_by(status=status_filter)
        
        if device_id:
            query = query.filter_by(device_id=int(device_id))
        
        if date_filter:
            date = datetime.fromisoformat(date_filter).date()
            query = query.filter(
                and_(
                    Booking.start_time >= datetime.combine(date, datetime.min.time()),
                    Booking.start_time < datetime.combine(date, datetime.max.time())
                )
            )
        
        bookings = query.order_by(Booking.start_time.asc()).all()
        
        return jsonify({
            'success': True,
            'bookings': [booking.to_dict() for booking in bookings]
        })
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()


@app.route('/api/bookings/<int:booking_id>', methods=['GET'])
def get_booking(booking_id):
    """Get specific booking details"""
    session = Session()
    try:
        booking = session.query(Booking).get(booking_id)
        if not booking:
            return jsonify({'success': False, 'error': 'Booking not found'}), 404
        
        return jsonify({
            'success': True,
            'booking': booking.to_dict()
        })
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()


@app.route('/api/bookings', methods=['POST'])
def create_booking():
    """Create new booking"""
    session = Session()
    try:
        data = request.json
        
        # Validate required fields
        if not data.get('device_id') or not data.get('start_time') or not data.get('duration_minutes'):
            return jsonify({'success': False, 'error': 'Missing required fields'}), 400
        
        device_id = data['device_id']
        start_time = datetime.fromisoformat(data['start_time'])
        duration_minutes = int(data['duration_minutes'])
        end_time = start_time + timedelta(minutes=duration_minutes)
        
        # Check device exists
        device = session.query(GamingDevice).get(device_id)
        if not device:
            return jsonify({'success': False, 'error': 'Device not found'}), 404
        
        # Check for conflicts
        conflicts = session.query(Booking).filter(
            Booking.device_id == device_id,
            Booking.status.in_(['pending', 'active']),
            or_(
                and_(Booking.start_time <= start_time, Booking.end_time > start_time),
                and_(Booking.start_time < end_time, Booking.end_time >= end_time),
                and_(Booking.start_time >= start_time, Booking.end_time <= end_time)
            )
        ).first()
        
        if conflicts:
            return jsonify({'success': False, 'error': 'Time slot not available'}), 409
        
        # Calculate price
        hours = duration_minutes / 60.0
        total_price = device.price_per_hour * hours
        
        # Generate booking code
        booking_code = generate_booking_code()
        
        # Create booking
        booking = Booking(
            booking_code=booking_code,
            device_id=device_id,
            player_name=data.get('player_name', ''),
            table_number=data.get('table_number'),
            start_time=start_time,
            end_time=end_time,
            duration_minutes=duration_minutes,
            total_price=total_price,
            status='pending'
        )
        
        session.add(booking)
        session.commit()
        
        # Notify staff
        socketio.emit('new_booking', booking.to_dict())
        
        return jsonify({
            'success': True,
            'booking': booking.to_dict()
        }), 201
        
    except Exception as e:
        session.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()


@app.route('/api/bookings/<int:booking_id>/status', methods=['PUT'])
def update_booking_status(booking_id):
    """Update booking status"""
    session = Session()
    try:
        data = request.json
        new_status = data.get('status')
        
        if new_status not in ['pending', 'active', 'completed', 'cancelled']:
            return jsonify({'success': False, 'error': 'Invalid status'}), 400
        
        booking = session.query(Booking).get(booking_id)
        if not booking:
            return jsonify({'success': False, 'error': 'Booking not found'}), 404
        
        booking.status = new_status
        booking.updated_at = datetime.utcnow()
        
        # Update device status if activating
        if new_status == 'active':
            device = booking.device
            device.status = 'occupied'
            device.current_session_end = booking.end_time
            socketio.emit('booking_activated', booking.to_dict())
        elif new_status in ['completed', 'cancelled']:
            device = booking.device
            device.status = 'available'
            device.current_session_end = None
        
        session.commit()
        
        return jsonify({
            'success': True,
            'booking': booking.to_dict()
        })
        
    except Exception as e:
        session.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()


@app.route('/api/bookings/verify/<code>', methods=['GET'])
def verify_booking(code):
    """Verify booking by code"""
    session = Session()
    try:
        booking = session.query(Booking).filter_by(booking_code=code.upper()).first()
        
        if not booking:
            return jsonify({'success': False, 'error': 'Invalid booking code'}), 404
        
        return jsonify({
            'success': True,
            'booking': booking.to_dict()
        })
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()


@app.route('/api/bookings/<int:booking_id>', methods=['DELETE'])
def cancel_booking(booking_id):
    """Cancel booking"""
    session = Session()
    try:
        booking = session.query(Booking).get(booking_id)
        if not booking:
            return jsonify({'success': False, 'error': 'Booking not found'}), 404
        
        booking.status = 'cancelled'
        booking.updated_at = datetime.utcnow()
        session.commit()
        
        return jsonify({'success': True})
    except Exception as e:
        session.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()


# ==================== STATIC FILE SERVING ====================

@app.route('/')
def index():
    """Serve welcome/selection page"""
    return send_from_directory('../frontend/customer', 'welcome.html')


@app.route('/order')
def order_page():
    """Redirect to welcome page"""
    return send_from_directory('../frontend/customer', 'welcome.html')


@app.route('/menu')
def menu_page():
    """Serve customer ordering page with table number"""
    return send_from_directory('../frontend/customer', 'index.html')


@app.route('/games')
def games_page():
    """Serve gaming devices page"""
    return send_from_directory('../frontend/customer', 'games.html')


@app.route('/staff/dashboard')
def staff_dashboard():
    """Serve staff dashboard"""
    return send_from_directory('../frontend/staff', 'dashboard.html')


@app.route('/staff/kitchen')
def staff_kitchen():
    """Serve kitchen dashboard"""
    return send_from_directory('../frontend/staff', 'kitchen.html')


@app.route('/customer/<path:path>')
def serve_customer_files(path):
    """Serve customer static files"""
    return send_from_directory('../frontend/customer', path)


@app.route('/staff/<path:path>')
def serve_staff_files(path):
    """Serve staff static files"""
    return send_from_directory('../frontend/staff', path)


@app.route('/assets/<path:path>')
def serve_assets(path):
    """Serve asset files"""
    return send_from_directory('../frontend/assets', path)


@app.route('/static/invoices/<path:filename>')
def serve_invoices(filename):
    """Serve invoice PDFs"""
    return send_from_directory('../frontend/invoices', filename)


# ==================== WEBSOCKET EVENTS ====================

@socketio.on('connect')
def handle_connect():
    """Handle client connection"""
    print('✅ Client connected')
    emit('connected', {'message': 'Connected to server'})


@socketio.on('disconnect')
def handle_disconnect():
    """Handle client disconnection"""
    print('❌ Client disconnected')


@socketio.on('join_order_room')
def handle_join_order_room(data):
    """Join room for specific order updates"""
    order_id = data.get('order_id')
    print(f'📱 Client joined order room: {order_id}')


@app.route('/api/analytics')
def get_analytics():
    """Get summarized stats for analytics dashboard with date filtering"""
    session = Session()
    try:
        start_date_str = request.args.get('start_date')
        end_date_str = request.args.get('end_date')
        
        now = datetime.utcnow()
        
        if start_date_str and end_date_str:
            start_date = datetime.fromisoformat(start_date_str)
            end_date = datetime.fromisoformat(end_date_str)
            if end_date.hour == 0 and end_date.minute == 0:
                end_date = end_date.replace(hour=23, minute=59, second=59)
        else:
            start_date = datetime(now.year, now.month, now.day)
            end_date = now

        # 1. Sales Stats (Only completed)
        total_food_sales = session.query(func.sum(Order.total_price))\
            .filter(Order.created_at >= start_date, Order.created_at <= end_date, Order.status == 'completed').scalar() or 0
        
        total_gaming_sales = session.query(func.sum(Booking.total_price))\
            .filter(Booking.created_at >= start_date, Booking.created_at <= end_date, Booking.status == 'completed').scalar() or 0
        
        total_orders_count = session.query(Order)\
            .filter(Order.created_at >= start_date, Order.created_at <= end_date, Order.status == 'completed').count()
            
        total_bookings_count = session.query(Booking)\
            .filter(Booking.created_at >= start_date, Booking.created_at <= end_date, Booking.status == 'completed').count()

        # 2. Top Items
        top_items_query = session.query(
            MenuItem.name_ar, 
            func.count(OrderItem.id).label('count')
        ).join(OrderItem).join(Order).filter(Order.created_at >= start_date, Order.created_at <= end_date, Order.status == 'completed')\
         .group_by(MenuItem.id).order_by(text('count DESC')).limit(5).all()
        
        top_items = [{"name": item[0], "count": item[1]} for item in top_items_query]

        # 3. Top Devices
        top_devices_query = session.query(
            GamingDevice.name, 
            func.count(Booking.id).label('count')
        ).join(Booking).filter(Booking.created_at >= start_date, Booking.created_at <= end_date, Booking.status == 'completed')\
         .group_by(GamingDevice.id).order_by(text('count DESC')).limit(5).all()
        
        top_devices = [{"name": device[0], "count": device[1]} for device in top_devices_query]

        return jsonify({
            'success': True,
            'stats': {
                'total_food_sales': float(total_food_sales),
                'total_gaming_sales': float(total_gaming_sales),
                'total_orders_count': total_orders_count,
                'total_bookings_count': total_bookings_count
            },
            'top_items': top_items,
            'top_devices': top_devices,
            'period': {
                'start': start_date.isoformat(),
                'end': end_date.isoformat()
            }
        })
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()


# ==================== AUTO SESSION TIMEOUT ====================

def check_expired_sessions():
    """Background task to automatically complete expired gaming sessions"""
    while True:
        try:
            time.sleep(30)  # Check every 30 seconds
            
            session = Session()
            now = datetime.utcnow()
            
            # Find active bookings that have expired
            expired_bookings = session.query(Booking).filter(
                Booking.status == 'active',
                Booking.end_time <= now
            ).all()
            
            for booking in expired_bookings:
                print(f'⏰ Auto-completing expired session: {booking.booking_code}')
                
                # Update booking status
                booking.status = 'completed'
                booking.updated_at = now
                
                # Update device status
                device = booking.device
                device.status = 'available'
                device.current_session_end = None
                
                session.commit()
                
                # Notify via WebSocket
                socketio.emit('session_expired', {
                    'booking_id': booking.id,
                    'booking_code': booking.booking_code,
                    'device_name': device.name
                })
                
                print(f'✅ Session {booking.booking_code} auto-completed')
            
            # Also send warnings for sessions ending soon (5 minutes)
            warning_time = now + timedelta(minutes=5)
            ending_soon = session.query(Booking).filter(
                Booking.status == 'active',
                Booking.end_time <= warning_time,
                Booking.end_time > now
            ).all()
            
            for booking in ending_soon:
                socketio.emit('session_ending_soon', {
                    'booking_id': booking.id,
                    'booking_code': booking.booking_code,
                    'device_name': booking.device.name,
                    'minutes_remaining': int((booking.end_time - now).total_seconds() / 60)
                })
            
            session.close()
            
        except Exception as e:
            print(f'❌ Error in session timeout checker: {e}')
            if session:
                session.close()



# ==================== INVOICE ENDPOINTS ====================

@app.route('/api/invoices', methods=['POST'])
def create_invoice():
    """Create new invoice"""
    session = Session()
    try:
        data = request.json
        order_id = data.get('order_id')
        payment_method = data.get('payment_method', 'cash')
        tax_amount = float(data.get('tax_amount', 0))
        discount_amount = float(data.get('discount_amount', 0))
        
        # Check if invoice exists for this order
        if order_id:
            existing = session.query(Invoice).filter_by(order_id=order_id).first()
            if existing:
                return jsonify({'success': False, 'error': 'Invoice already exists for this order'}), 409
                
            order = session.query(Order).get(order_id)
            if not order:
                return jsonify({'success': False, 'error': 'Order not found'}), 404
                
            # Create invoice from order
            invoice = Invoice(
                invoice_number=f"INV-{int(time.time())}",
                order_id=order.id,
                total_amount=order.total_price,
                tax_amount=tax_amount,
                discount_amount=discount_amount,
                final_amount=order.total_price + tax_amount - discount_amount,
                payment_method=payment_method,
                status='paid',
                items_snapshot=str([item.to_dict() for item in order.items])
            )
            session.add(invoice)
            session.commit()
            
            # Generate PDF
            # Use absolute path to ensure correct location
            output_dir = os.path.join(os.path.dirname(__file__), '..', 'frontend', 'invoices')
            generator = InvoiceGenerator(output_dir=output_dir)
            invoice_data = {
                'invoice_number': invoice.invoice_number,
                'customer_name': f"طاولة {order.table_number}",
                'items': [{'name': item.menu_item.name_ar, 'quantity': item.quantity, 'price': item.price} for item in order.items],
                'total_amount': invoice.total_amount,
                'tax_amount': invoice.tax_amount,
                'discount_amount': invoice.discount_amount,
                'final_amount': invoice.final_amount,
                'payment_method': invoice.payment_method
            }
            pdf_path = generator.generate(invoice_data)
            
            # Update PDF URL (relative path)
            invoice.pdf_url = f"/static/invoices/{os.path.basename(pdf_path)}"
            session.commit()
            
            return jsonify({
                'success': True,
                'invoice': invoice.to_dict()
            }), 201
            
        else:
            # Manual Invoice logic
            customer_name = data.get('customer_name', 'Guest')
            items_data = data.get('items', [])
            manual_total = float(data.get('total_amount', 0))
            
            if not items_data and manual_total <= 0:
                 return jsonify({'success': False, 'error': 'Invoice must have items or a total amount'}), 400

            # Create invoice record
            invoice = Invoice(
                invoice_number=f"INV-{int(time.time())}",
                order_id=None,
                total_amount=manual_total,
                tax_amount=tax_amount,
                discount_amount=discount_amount,
                final_amount=manual_total + tax_amount - discount_amount,
                payment_method=payment_method,
                status='paid',
                items_snapshot=str(items_data),
                customer_name=customer_name
            )
            session.add(invoice)
            session.commit()

            # Generate PDF
            # Use absolute path to ensure correct location
            output_dir = os.path.join(os.path.dirname(__file__), '..', 'frontend', 'invoices')
            generator = InvoiceGenerator(output_dir=output_dir)
            
            # Prepare items for generator
            pdf_items = []
            for item in items_data:
                pdf_items.append({
                    'name': item.get('name', 'Item'),
                    'quantity': item.get('quantity', 1),
                    'price': float(item.get('price', 0))
                })

            invoice_data_pdf = {
                'invoice_number': invoice.invoice_number,
                'customer_name': customer_name,
                'items': pdf_items,
                'total_amount': invoice.total_amount,
                'tax_amount': invoice.tax_amount,
                'discount_amount': invoice.discount_amount,
                'final_amount': invoice.final_amount,
                'payment_method': invoice.payment_method
            }
            
            try:
                pdf_path = generator.generate(invoice_data_pdf)
                # Update PDF URL
                invoice.pdf_url = f"/static/invoices/{os.path.basename(pdf_path)}"
                session.commit()
            except Exception as e:
                print(f"Error generating PDF: {e}")

            return jsonify({
                'success': True,
                'invoice': invoice.to_dict()
            }), 201

    except Exception as e:
        session.rollback()
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()

@app.route('/api/invoices', methods=['GET'])
def get_invoices():
    """Get all invoices"""
    session = Session()
    try:
        invoices = session.query(Invoice).order_by(Invoice.created_at.desc()).all()
        return jsonify({
            'success': True,
            'invoices': [inv.to_dict() for inv in invoices]
        })
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        session.close()


# ==================== SERVER STARTUP ====================

if __name__ == '__main__':
    print('=' * 60)
    print('🚀 QR Ordering System - Local Server')
    print('=' * 60)
    print('📡 Server starting...')
    print('🌐 Access from:')
    print('   - Customer: http://localhost:5000/order?table=1')
    print('   - Staff:    http://localhost:5000/staff/dashboard')
    print('   - Kitchen:  http://localhost:5000/staff/kitchen')
    print('=' * 60)
    
    # Start background session timeout checker
    timeout_thread = threading.Thread(target=check_expired_sessions, daemon=True)
    timeout_thread.start()
    print('⏰ Session timeout checker started')
    
    # Start Firebase Sync Service
    sync_service = start_sync_service()
    print('☁️ Firebase Sync service started')
    print('=' * 60)
    
    socketio.run(app, host='0.0.0.0', port=5000, debug=True, allow_unsafe_werkzeug=True)
