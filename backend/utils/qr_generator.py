"""
QR Code Generator for Table Numbers
Generates QR codes that link to the ordering page with table number
"""
import qrcode
import os
import argparse


def generate_qr_codes(num_tables=20, server_ip='192.168.1.10', port=5000):
    """
    Generate QR codes for each table/device
    
    Args:
        num_tables: Number of tables/devices to generate QR codes for
        server_ip: Local IP address of the server
        port: Port number the server is running on
    """
    # Create output directory
    output_dir = os.path.join(os.path.dirname(__file__), '..', '..', 'qr_codes')
    os.makedirs(output_dir, exist_ok=True)
    
    print(f'🎯 Generating QR codes for {num_tables} tables...')
    print(f'📡 Server: http://{server_ip}:{port}')
    print('=' * 60)
    
    for table_num in range(1, num_tables + 1):
        # Create URL for this table
        url = f'http://{server_ip}:{port}/order?table={table_num}'
        
        # Generate QR code
        qr = qrcode.QRCode(
            version=1,
            error_correction=qrcode.constants.ERROR_CORRECT_L,
            box_size=10,
            border=4,
        )
        qr.add_data(url)
        qr.make(fit=True)
        
        # Create image
        img = qr.make_image(fill_color="black", back_color="white")
        
        # Save image
        filename = f'table_{table_num:02d}.png'
        filepath = os.path.join(output_dir, filename)
        img.save(filepath)
        
        print(f'✅ Table {table_num:02d}: {filename}')
    
    print('=' * 60)
    print(f'✨ Successfully generated {num_tables} QR codes!')
    print(f'📁 Location: {output_dir}')
    print('\n💡 Next steps:')
    print('   1. Print the QR codes')
    print('   2. Place them on tables/gaming devices')
    print('   3. Customers scan to order!')


def generate_single_qr(table_number, server_ip='192.168.1.10', port=5000):
    """Generate a single QR code for a specific table"""
    output_dir = os.path.join(os.path.dirname(__file__), '..', '..', 'qr_codes')
    os.makedirs(output_dir, exist_ok=True)
    
    url = f'http://{server_ip}:{port}/order?table={table_number}'
    
    qr = qrcode.QRCode(
        version=1,
        error_correction=qrcode.constants.ERROR_CORRECT_L,
        box_size=10,
        border=4,
    )
    qr.add_data(url)
    qr.make(fit=True)
    
    img = qr.make_image(fill_color="black", back_color="white")
    filename = f'table_{table_number}.png'
    filepath = os.path.join(output_dir, filename)
    img.save(filepath)
    
    print(f'✅ Generated QR code for Table {table_number}')
    print(f'📁 Saved to: {filepath}')
    print(f'🔗 URL: {url}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Generate QR codes for ordering system')
    parser.add_argument('--tables', type=int, default=20, help='Number of tables (default: 20)')
    parser.add_argument('--ip', type=str, default='192.168.1.10', help='Server IP address (default: 192.168.1.10)')
    parser.add_argument('--port', type=int, default=5000, help='Server port (default: 5000)')
    parser.add_argument('--single', type=str, help='Generate single QR code for specific table/location name (e.g. "VIP", "Garden-1")')
    
    args = parser.parse_args()
    
    if args.single:
        generate_single_qr(args.single, args.ip, args.port)
    else:
        generate_qr_codes(args.tables, args.ip, args.port)
