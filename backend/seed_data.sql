INSERT INTO centers (name, type, latitude, longitude, contact, status, address, is_24h) VALUES
('City General Hospital', 'hospital', 40.712776, -74.005974, '+1-555-0100', 'open', '149 Broadway, New York, NY', 1),
('Downtown Police Precinct', 'police', 40.73061, -73.935242, '+1-555-0110', 'open', '45 Precinct Ave, New York, NY', 0),
('Metro Ambulance Hub', 'ambulance', 40.758896, -73.98513, '+1-555-0120', 'busy', '77 Emergency Rd, New York, NY', 1),
('Sunrise Pharmacy', 'pharmacy', 40.741895, -73.989308, '+1-555-0130', 'open', '88 Health Blvd, New York, NY', 1),
('Harbor Urgent Care', 'hospital', 40.700292, -73.987495, '+1-555-0140', 'closed', '200 Atlantic Ave, Brooklyn, NY', 0),
('Uptown Police Substation', 'police', 40.785091, -73.968285, '+1-555-0150', 'open', '10 Central Park W, New York, NY', 0);

INSERT INTO reports (reporter_name, reporter_contact, latitude, longitude, address, type, description, status) VALUES
('Alex Kim', '+1-555-0200', 40.716, -74.0, 'Church St & Vesey St, New York, NY', 'medical', 'Cyclist hit by car, needs ambulance.', 'in_progress'),
('Jamie Rivera', '+1-555-0201', 40.751, -73.99, '8th Ave & W 34th St, New York, NY', 'police', 'Suspicious package near subway entrance.', 'new');
