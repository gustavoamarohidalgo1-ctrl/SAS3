\set ON_ERROR_STOP on

select set_config(
  'cobraclaro.target_scale_organizations',
  :'scale_organizations',
  false
);
select set_config(
  'cobraclaro.target_clients_per_organization',
  :'clients_per_organization',
  false
);
select set_config(
  'cobraclaro.target_invoices_per_organization',
  :'invoices_per_organization',
  false
);
