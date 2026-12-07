# Project Overview — KinoVista 3D

## Problem Statement
Conventional cinema booking websites show flat 2D seat grids that give moviegoers zero spatial intuition about screen distance, viewing angle, vertical rake, or auditorium ambiance, while theatre operators lack unified tools to test pricing rules, concurrency edge cases, and layout revisions safely.

## Goals & Scope
- Deliver a production-structured cinema ticketing platform anchored by a realistic, configurable 3D auditorium reconstruction informed by public references of Screen 1 at Ram Muthuram Cinemas (dark environment, red-cove coffered ceiling, gold-framed red velvet wall bays, scalloped screen pelmet, red/black push-back seating, and lift accessibility) without using third-party brand identity.
- Synchronize three connected environments over one relational database and WebSocket bus:
  1. **Customer Booking Experience** (3D + 2D fallback seat selection, server-side locking, smart sightline recommendations, checkout, signed QR tickets).
  2. **Theatre Operations & 3D Auditorium Editor** (movies, shows, versioned 3D layout editor, dynamic pricing, gate QR scanner, live analytics).
  3. **3D Simulation Laboratory** (isolated live booking contention, parallel stress testing, occupancy patterns, dynamic pricing lab, viewing-angle comparison).
