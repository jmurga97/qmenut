-- Carries the history of the seven per-family tables into analytics_daily before 0033 drops them.
INSERT INTO analytics_daily (branch_id, day, metric, key, count)
SELECT branch_id, day, 'menu_view', '', SUM(views) FROM menu_view_daily GROUP BY branch_id, day
UNION ALL
SELECT branch_id, day, 'menu_view.language', language_code, SUM(views) FROM menu_view_daily GROUP BY branch_id, day, language_code
UNION ALL
SELECT branch_id, day, 'menu_view.qr', '', SUM(views) FROM menu_view_daily WHERE source = 'qr' GROUP BY branch_id, day
UNION ALL
SELECT branch_id, day, 'menu_view.standalone', '', SUM(views) FROM menu_view_daily WHERE display_mode = 'standalone' GROUP BY branch_id, day
UNION ALL
SELECT branch_id, day, 'menu_view.hour', CAST(hour AS TEXT), loads FROM hourly_activity_daily;
--> statement-breakpoint
INSERT INTO analytics_daily (branch_id, day, metric, key, count)
SELECT branch_id, day, 'dish_opened', dish_id, SUM(views) FROM dish_view_daily GROUP BY branch_id, day, dish_id
UNION ALL
SELECT branch_id, day, 'dish_opened.featured', '', SUM(views) FROM dish_view_daily WHERE source = 'featured' GROUP BY branch_id, day
UNION ALL
SELECT branch_id, day, 'menu_category_reached', '', SUM(reached_count) FROM category_activity_daily GROUP BY branch_id, day
UNION ALL
SELECT branch_id, day, 'menu_category_selected', '', SUM(selected_count) FROM category_activity_daily GROUP BY branch_id, day
UNION ALL
SELECT branch_id, day, 'contact_action_tapped', channel, SUM(action_count) FROM contact_action_daily GROUP BY branch_id, day, channel;
--> statement-breakpoint
INSERT INTO analytics_daily (branch_id, day, metric, key, count)
SELECT branch_id, day, event_code, '', count FROM event_counter_daily;
--> statement-breakpoint
-- Promotion opens were stored per restaurant: use the promotion's branch, or the first one for removed promotions.
INSERT INTO analytics_daily (branch_id, day, metric, key, count)
SELECT COALESCE(p.branch_id, b.id), o.day, 'promo_opened', o.promotion_id, SUM(o.open_count)
FROM promotion_open_daily o
JOIN branches b ON b.id = (SELECT MIN(id) FROM branches WHERE restaurant_id = o.restaurant_id)
LEFT JOIN promotions p ON p.id = o.promotion_id
GROUP BY COALESCE(p.branch_id, b.id), o.day, o.promotion_id;
